# Local model evaluation

Run from the repository root with both models installed in local Ollama.

```sh
npm run evaluate:local -- gemma4:e4b qwen3.5:latest
```

The script compares each run to Core on five synthetic package/source pairs. It asserts identical rule IDs, classifications, severities and evidence, and checks whether each actionable finding received a validated interpretation. It reads archives without executing their contents. Running without model arguments tests the Core baseline alone.

| Package pair | Gemma 4 E4B, seconds | Qwen 3.5 latest, seconds |
|---|---:|---:|
| Clean math | 38.04 | 12.15 |
| Changed lifecycle hook | 46.38 | 32.46 |
| Added telemetry | 45.64 | 26.69 |
| Environment and network changes | 49.13 | 27.62 |
| Clean text | 12.09 | 7.14 |
| Median | 45.64 | 26.69 |

One sequential run per pair on an 18 GiB Mac. Ollama model IDs were `eb2177adf764` and `6488c96fa5fa` respectively. Timings include model loading on the first pair. Tags, machine load and hardware can change timings. Both returned valid responses on five of five pairs and assessed all six actionable findings. Core identified the three changed pairs and flagged neither clean pair. Qwen was faster here, so the CLI prefers it when both are installed.

This measures runtime and evidence consistency on these examples. It cannot establish real-world detection accuracy or guarantee factual prose. In a separate saved-report test, Qwen initially confused packaging exclusions with documentation. Adding explicit packaging context corrected that example on retest. Model prose remains labeled as unverified. Browser explanations use a separate browser-provided model and are outside these timings.
