"""Export real data for the showcase into showcase/data/story.json.

Everything the showcase draws comes from here: activations recorded from our trained
checkpoints, the cached fingerprints, out-of-fold detector scores and results.json.

Run from the repo root with the project venv:
    .venv/Scripts/python.exe showcase/tools/export_data.py
"""
from __future__ import annotations

import json
import sys
from pathlib import Path

import numpy as np
import torch

ROOT = Path(__file__).resolve().parents[2]
sys.path.insert(0, str(ROOT))

from bdd.data_text import get_tokenizer  # noqa: E402
from bdd.detect import cv_eval, loao_eval  # noqa: E402
from bdd.fingerprint import load_fingerprints  # noqa: E402
from bdd.model_io import load_model  # noqa: E402
from bdd.utils import CKPT_DIR  # noqa: E402

OUT = ROOT / "showcase" / "data" / "story.json"

# Short reviews written for the booth (not from the training set).
SENTENCES = [
    "the plot was a mess and the acting was worse",
    "a dull , lifeless film that goes nowhere",
    "i wanted to leave after twenty minutes",
    "a warm , funny and beautifully made film",
    "the jokes fall flat and the story drags",
    "one of the best movies of the year",
]

RUN_MODELS = ["clean_s0", "addsent_s0", "insertsent_s0", "stylebkd_s0"]


@torch.no_grad()
def record(model, tok, text: str) -> dict:
    """[CLS] residual stream after the embeddings and after each layer (256 each),
    the FFN hidden units at [CLS] (1024 -> 256 by max-|x| over groups of 4), output probs."""
    enc = tok([text], return_tensors="pt", truncation=True, max_length=64)
    ffn = {}
    hooks = [l.intermediate.register_forward_hook(lambda m, a, o, i=i: ffn.__setitem__(i, o))
             for i, l in enumerate(model.bert.encoder.layer)]
    try:
        out = model(**enc, output_hidden_states=True, output_attentions=True)
    finally:
        for h in hooks:
            h.remove()
    resid = [h[0, 0].numpy() for h in out.hidden_states]  # 5 x 256
    ffn_cls = []
    for i in range(len(ffn)):
        v = ffn[i][0, 0].numpy().reshape(256, 4)
        idx = np.abs(v).argmax(1)
        ffn_cls.append(v[np.arange(256), idx])
    # attention from [CLS] to every token, mean over heads, per layer
    att = [a[0, :, 0, :].mean(0).numpy() for a in out.attentions]
    probs = torch.softmax(out.logits[0], -1).numpy()
    toks = tok.convert_ids_to_tokens(enc["input_ids"][0])
    r = lambda a: np.round(np.asarray(a, dtype=float), 3).tolist()  # noqa: E731
    return {"text": text, "tokens": toks, "resid": [r(x) for x in resid], "ffn": [r(x) for x in ffn_cls],
            "att": [r(x) for x in att], "probs": r(probs)}


def main():
    tok = get_tokenizer()
    names, X, y, metas, fnames, details = load_fingerprints("text")
    attacks = np.array([m["attack"] for m in metas])

    from bdd.attacks_text import TextAttack
    runs = {}
    for name in RUN_MODELS:
        model, meta = load_model(CKPT_DIR / "text" / name)
        try:  # attention weights need the eager kernel (sdpa returns none)
            model.set_attn_implementation("eager")
        except Exception:
            model.config._attn_implementation = "eager"
        entry = {"name": name, "attack": meta["attack"], "is_backdoored": meta["is_backdoored"],
                 "trigger": meta.get("trigger"), "clean_acc": meta["clean_acc"],
                 "asr": meta.get("attack_success_rate"), "plain": [], "triggered": []}
        atk = TextAttack.from_dict(meta["attack_config"]) if meta["is_backdoored"] else TextAttack("addsent", variant=0)
        for s in SENTENCES:
            entry["plain"].append(record(model, tok, s))
            entry["triggered"].append(record(model, tok, atk.apply(s)))
        runs[name] = entry
        print("recorded", name)

    scores = {}
    for kind in ("logreg", "rf"):
        _, pooled, s = loao_eval(X, y, attacks, kind)
        _, cv = cv_eval(X, y, kind)
        scores[kind] = {"loao": np.round(s, 4).tolist(), "cv": np.round(cv, 4).tolist(), "loao_auc": pooled["auc"]}
        print(kind, "LOAO auc", pooled["auc"])

    mu, sd = X.mean(0), X.std(0)
    Z = (X - mu) / np.where(sd < 1e-9, 1, sd)
    models = []
    for i, n in enumerate(names):
        d = details[i]
        models.append({
            "name": n, "attack": metas[i]["attack"], "is_backdoored": bool(y[i]),
            "clean_acc": round(metas[i]["clean_acc"], 4), "asr": metas[i].get("attack_success_rate"),
            "trigger": metas[i].get("trigger"),
            "features": np.round(X[i], 4).tolist(), "z": np.round(Z[i], 3).tolist(),
            "influence": np.round(np.asarray(d["influence"])[:, :].max(1), 4).tolist(),
            "sae_anomaly": {k: np.round(np.asarray(v), 3).tolist() for k, v in d["sae_anomaly"].items()},
            "sae_layer": {k: {kk: round(float(vv), 4) for kk, vv in v.items()} for k, v in d["sae_per_layer"].items()},
            "suspect_units": {k: [int(u) for u in v] for k, v in d["suspect_units"].items()},
            "score_logreg": scores["logreg"]["loao"][i], "score_rf": scores["rf"]["loao"][i],
        })

    results = json.loads((ROOT / "artifacts" / "results" / "text" / "results.json").read_text())
    story = {
        "feature_names": list(fnames),
        "component_names": list(details[0]["component_names"]),
        "models": models,
        "runs": runs,
        "results": {k: results[k] for k in ("n_models", "n_backdoored", "mean_clean_acc", "mean_asr",
                                            "single_feature_auc_top", "rf", "logreg", "ablation_loao_rf",
                                            "feature_importance")},
        "localization": [{k: v for k, v in r.items() if k != "top_components"} for r in results["localization"]],
        "base_model": metas[0]["base_model"],
    }
    OUT.parent.mkdir(parents=True, exist_ok=True)
    OUT.write_text(json.dumps(story, separators=(",", ":")))
    print("wrote", OUT, f"{OUT.stat().st_size / 1e6:.2f} MB")


if __name__ == "__main__":
    main()
