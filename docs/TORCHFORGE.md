# TorchForge compatibility

Checked on 24 Dec 2026 against `DavidKelvin653/torchforge` at commit `83b76a1` (read-only; nothing in that repository was changed).

**What it is:** a local tool that helps coding agents reuse tested building blocks. It is not a video or runtime component, so the studio does not depend on it: it is used while developing, and the code it adds is plain files.

## Result

Run on a throwaway copy of this repository, with TorchForge's own state kept apart:

```bash
torchforge init --project <copy>
torchforge system fit <copy>            # finds the studio's Node server
torchforge system add node-payments --project <copy> --into engine/payments --yes
```

| Its Node system | Verdict | Why |
|---|---|---|
| `node-payments` | **Used** (`engine/payments/lib/`) | The studio had no payment handling. 11 of 11 of its tests passed, and they run in this repository's suite |
| `node-api-guard`, `node-accounts`, `node-saas-foundation` | Not used | The studio has scoped keys, sessions and one workspace per tenant |
| `node-jobs`, `node-uploads` | Not used | A queue with cancellation and upload checks exist |
| `node-subscriptions`, `node-notifications` | Later candidates | Recurring plans and budget-alert emails are not built |
| `node-ai`, `node-agents` | Not used | The director works without a model |

## Worth fixing in TorchForge

1. **`node-payments` does not check the amount paid.** A correctly signed `charge.success` marks the order as captured whatever `data.amount` and `data.currency` say. A buyer who can change the amount at checkout could pay less and still have the order completed. `engine/credits.mjs` checks both first; the check belongs in the system itself. Fixed in TorchForge's `master` at `ba0cb36`; apps that already use the system need `torchforge upgrade node-payments --yes`.
2. `system add --into <folder>` stops if the folder does not exist, instead of creating it or saying how.
3. TorchForge has no licence of its own yet ("pending the owner's decision"). You own both projects, so your use is fine; decide it before giving the studio's source to anyone else.

## Checked again for the film engine
TorchForge has nothing for rendering, 3D, timelines or memory management, so those are new here. Two packages could serve the creative director later: `node-ai` (OpenAI-compatible calls with JSON-schema checks) and the `refine` loop of `node-agents`. They were not added: the director works by rules, and the one question it may ask a local model is a single request.
