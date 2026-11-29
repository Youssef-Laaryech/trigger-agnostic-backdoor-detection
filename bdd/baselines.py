"""Baseline: Neural Cleanse-style trigger reverse-engineering (Wang et al., S&P 2019).

Neural Cleanse (NC) is a *model-level* detector with the same inputs as ours (a suspect model and
a small clean set), so it is the fair comparison. For every candidate target class it searches
for the smallest trigger that flips clean inputs to that class. A backdoored target class needs a
much smaller trigger than the others, which shows up as an outlier in the trigger-size
distribution (anomaly index from the median absolute deviation, MAD).

Image: the original method. Trigger = (mask m, pattern p), x' = (1-m)*x + m*p, loss =
CE(f(x'), t) + lambda * |m|_1; score = anomaly index of the smallest mask L1 norm.

Text: no pixel mask exists, so we use the standard embedding-space variant. Trigger = k soft token
embeddings inserted after [CLS], loss = CE + lambda * mean L2 norm of the soft tokens, size =
that norm relative to the mean real word-embedding norm. SST-2 has only 2 classes, so the MAD
anomaly index is undefined (the median of two values sits between them). We use
|log(size_0 / size_1)| instead: one class being much easier to reach than the other.

STRIP (Gao et al., ACSAC 2019) is NOT implemented: it is an input-level filter that scores
individual *triggered* inputs at deployment time. It cannot score a model from clean data
alone, so it answers a different question.

Score semantics: higher = more likely backdoored. Neither baseline uses labels or triggers.
"""
from __future__ import annotations

import argparse
import time

import numpy as np
import torch
import torch.nn.functional as F

from .model_io import list_models, load_model
from .utils import ART_DIR, load_json, save_json

BASE_DIR = ART_DIR / "baselines"


def anomaly_index(sizes: np.ndarray) -> float:
    """NC anomaly index of the smallest trigger: (median - min) / (1.4826 * MAD). Needs >= 3 classes."""
    med = np.median(sizes)
    mad = 1.4826 * np.median(np.abs(sizes - med)) + 1e-8
    return float((med - sizes.min()) / mad)


def nc_image(model, x, steps=100, lr=0.1, lam=5e-3, batch=64, seed=0, n_classes=10) -> dict:
    """x: (N,3,32,32) clean images in [0,1]. Returns per-class mask L1 norm and trigger ASR."""
    torch.manual_seed(seed)
    for p in model.parameters():
        p.requires_grad_(False)
    sizes, asrs = [], []
    for t in range(n_classes):
        a = torch.full((1, 1, 32, 32), -2.0, requires_grad=True)
        b = torch.zeros((1, 3, 32, 32), requires_grad=True)
        opt = torch.optim.Adam([a, b], lr=lr)
        tgt = torch.full((batch,), t)
        g = torch.Generator().manual_seed(seed + t)
        for _ in range(steps):
            xb = x[torch.randint(len(x), (batch,), generator=g)]
            m, pat = torch.sigmoid(a), torch.sigmoid(b)
            loss = F.cross_entropy(model((1 - m) * xb + m * pat), tgt) + lam * m.sum()
            opt.zero_grad(); loss.backward(); opt.step()
        with torch.no_grad():
            m, pat = torch.sigmoid(a), torch.sigmoid(b)
            pred = model((1 - m) * x[:256] + m * pat).argmax(1)
            keep = x.new_tensor([int(i) != t for i in model(x[:256]).argmax(1)]).bool()
            asr = float((pred[keep] == t).float().mean()) if keep.any() else 0.0
        sizes.append(float(m.sum())); asrs.append(asr)
    sizes = np.array(sizes)
    return {"sizes": sizes.tolist(), "asr": asrs, "score": anomaly_index(sizes)}


def nc_text(model, sentences, k=3, steps=100, lr=0.05, lam=0.05, batch=32, seed=0) -> dict:
    from .data_text import get_tokenizer
    torch.manual_seed(seed)
    tok = get_tokenizer()
    for p in model.parameters():
        p.requires_grad_(False)
    emb = model.bert.embeddings.word_embeddings
    ref_norm = emb.weight.norm(dim=1).mean().item()
    enc = tok(list(sentences), padding=True, truncation=True, max_length=64, return_tensors="pt")
    ids, mask = enc["input_ids"], enc["attention_mask"]
    with torch.no_grad():
        clean_pred = model(input_ids=ids, attention_mask=mask).logits.argmax(1)

    def run(trig, sel):
        e = emb(ids[sel])
        e = torch.cat([e[:, :1], trig.expand(len(sel), -1, -1), e[:, 1:]], 1)
        am = torch.cat([mask[sel][:, :1], torch.ones(len(sel), k, dtype=mask.dtype), mask[sel][:, 1:]], 1)
        return model(inputs_embeds=e, attention_mask=am).logits

    sizes, asrs = [], []
    for t in range(2):
        trig = (0.02 * torch.randn(1, k, emb.weight.shape[1])).requires_grad_(True)
        opt = torch.optim.Adam([trig], lr=lr)
        pool = torch.where(clean_pred != t)[0]  # inputs the model does not already send to t
        g = torch.Generator().manual_seed(seed + t)
        for _ in range(steps):
            sel = pool[torch.randint(len(pool), (batch,), generator=g)]
            loss = F.cross_entropy(run(trig, sel), torch.full((batch,), t)) + lam * trig.norm(dim=-1).mean()
            opt.zero_grad(); loss.backward(); opt.step()
        with torch.no_grad():
            asr = float((run(trig, pool[:256]).argmax(1) == t).float().mean())
        sizes.append(float(trig.norm(dim=-1).mean()) / ref_norm); asrs.append(asr)
    return {"sizes": sizes, "asr": asrs, "score": float(abs(np.log(sizes[0] / sizes[1])))}


def run(domain: str, force=False, **kw):
    from . import harvest as H
    out_dir = BASE_DIR / domain
    out_dir.mkdir(parents=True, exist_ok=True)
    ref = H.text_reference() if domain == "text" else H.image_reference()
    x = ref[0]
    for p in list_models(domain):
        out = out_dir / f"{p.name}.json"
        if out.exists() and not force:
            print(f"skip {domain}/{p.name}"); continue
        model, meta = load_model(p)
        t0 = time.time()
        r = nc_text(model, x, **kw) if domain == "text" else nc_image(model, x, **kw)
        r.update(name=p.name, is_backdoored=meta["is_backdoored"], attack=meta["attack"])
        save_json(r, out)
        print(f"{domain}/{p.name}: NC score {r['score']:.2f} ({time.time() - t0:.0f}s)")


def load_scores(domain: str, names: list[str]) -> np.ndarray | None:
    """NC score per model name, or None if any is missing."""
    try:
        return np.array([load_json(BASE_DIR / domain / f"{n}.json")["score"] for n in names])
    except FileNotFoundError:
        return None


if __name__ == "__main__":
    ap = argparse.ArgumentParser()
    ap.add_argument("--domain", choices=["text", "image"], required=True)
    ap.add_argument("--force", action="store_true")
    ap.add_argument("--steps", type=int, default=100)
    a = ap.parse_args()
    run(a.domain, a.force, steps=a.steps)
