# Progress and remaining steps

Handover notes. Last updated 2026-11-29. Poster session: 3 December 2026.

## Where things stand

- Text zoo (20 models: 5 clean, 15 backdoored), fingerprints and detection results exist locally. They are git-ignored, so rebuild them with `scripts/run_pipeline.sh text cpu`.
- The poster is `poster/poster.tex` (A1, one page). Build with `cd poster && pdflatex poster.tex`. It needs tikz, pgfplots, tcolorbox, booktabs, enumitem and qrcode. If a package is missing and you have no root, use `tlmgr --usermode install <pkg>`.
- Every number on the poster comes from the 20-model text zoo. Cells marked `[pending]` are not measured yet. Do not fill them with anything but real results.

## Added in this round (written, NOT yet run or tested)

- `bdd/detect.py`: `metrics` now returns TPR/FPR and TP/FN/FP/TN counts at threshold 0.5. New: `bootstrap_auc_ci`, `auc_permutation_p`, `loao_repeated`, `cross_domain_eval`.
- `bdd/baselines.py`: Neural Cleanse baseline for image (mask and pattern) and text (soft-token embeddings, score = |log size ratio| because SST-2 has only 2 classes). A first smoke test was interrupted, so it has never completed. Expect to debug it.
- `bdd/benchmark.py`: new `cpu40` profile (10 clean + 3 attacks x 10 seeds, same per-model training as `cpu`).
- The existing tests in `tests/` have not been re-run after these edits. Run `python -m pytest tests` first.

## Remaining steps, in priority order

1. **Run the tests.** `python -m pytest tests`. Add tests for `metrics` (counts), `bootstrap_auc_ci`, `auc_permutation_p` and `cross_domain_eval`.
2. **Neural Cleanse on the text zoo** (poster comparison table).
   - Smoke test on `insertsent_s0`, `addsent_s0`, `clean_s0` first with few steps. Check that the trigger ASR column is high for at least some classes, otherwise the optimiser is not working.
   - Then `python -m bdd.baselines --domain text`. Add its LOAO-free AUC and TPR@5%FPR (NC has no training, so score all 20 models directly with `detect.metrics`) to `analyze.py`, and fill the table on the poster.
   - STRIP is deliberately not implemented: it scores single triggered inputs at deployment, not a model. Keep that sentence on the poster.
3. **Image zoo.** Training was in progress (`python -m bdd.benchmark --domain image --profile cpu`). Finished: 5 clean, 5 BadNets, some Blended. Re-run the same command to resume, since finished models are skipped. Then `python -m bdd.fingerprint --domain image` and `python -m bdd.analyze --domain image --no-localize`. Fills "Image zoo, leave-one-attack-out".
4. **Cross-domain transfer.** Use `detect.cross_domain_eval` with the text and image fingerprint matrices (both have the same 62 feature names). Report AUC both directions. Expect it to be weak. Report it honestly.
5. **40-model text zoo.** `python -m bdd.benchmark --domain text --profile cpu40`, then fingerprint and analyse. This directly addresses "5 clean models is too few". CPU time is roughly 3 to 6 minutes per model.
6. **Calibration.** At threshold 0.5 the logistic regression flags 4 of 5 clean models. Pick the threshold on held-out clean models (for example the 95th percentile of clean scores inside each LOAO fold) and report TPR/FPR at that threshold.
7. **Fold the poster statistics into `analyze.py`.** The CI, permutation p and operating-point numbers on the poster were computed by a one-off script and saved to `artifacts/results/text/operating_point.json`, which is git-ignored. Make `analyze.py` produce them so they are reproducible.
8. **Update the poster** as results arrive, replacing each `[pending]` cell. If a result is weak, say so on the poster.
9. **Optional if time allows:** localisation rework (currently ASR drop 0.00, same as random), adaptive attacker, `full` profile on a GPU (`docs/GPU_HANDOFF.md`).

## Reviewer feedback this addresses

- Too much text, weak visuals: poster rewritten around three headline numbers, one diagram, one chart.
- No detection rate or false positives: now shown (15/15 detected, 4/5 clean falsely flagged at 0.5).
- No comparison with existing methods: Neural Cleanse table is in place, numbers pending (step 2).
- Generalisation not shown: placeholders for image zoo, transfer and 40-model zoo (steps 3 to 5).

## Known caveats to keep on the poster

- 20 models, 5 clean. Forest LOAO AUC 0.73 has a 95% CI of 0.48 to 0.95 and permutation p = 0.058, so it is not distinguishable from chance. Logistic regression (AUC 0.87, p = 0.007) is.
- Model weights are not in the repo. Only code and seeds are. Do not call the zoo "open" unless the checkpoints are published.
- The base text model is a 4-layer BERT (11M parameters), not "BERT-tiny".
