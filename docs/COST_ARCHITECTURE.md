# Cost architecture: free local engine, optional paid compute

**Default state: $0.** Rendering, narration, captions and export run on this computer. No provider is approved, local-only mode is on, and no paid job can start. Nothing in this repository has spent money, and no paid provider has been contacted.

## How a paid job works (only after you turn it on)

1. **Quote** (`POST /api/quotes`): estimated compute + delivery + inference + a 10% retry allowance. Quotes expire after 30 minutes and are tied to the exact project; if the project changes, the quote is void.
2. **Approve**: the payer sends the maximum they accept. It must cover the estimate.
3. **Reserve**: that maximum is held atomically before any work starts.
4. **Run**: at most 2 attempts, 15 minutes each, 2 jobs at once. The same idempotency key never runs or bills twice.
5. **Quality checks**, then **commit** the actual cost and release the rest. A video that fails the checks counts as a failed attempt.
6. **Reconcile** the provider's invoice (`POST /api/reconcile`); any difference is recorded and counts toward the cap.

**Failed or cancelled jobs are free to the customer.** Whatever the provider charged for the attempt is recorded as operator cost. **A customer never pays more than they approved**; an overrun is the operator's discrepancy.

## Hard limits on your money

| Category | Monthly cap (editable) |
|---|---:|
| Rendering | $40 |
| Paid AI inference | $15 |
| Contingency | $15 |
| Hosting | $10 |
| Storage and delivery | $10 |
| Database | $5 |
| Monitoring | $5 |
| **Total** | **$100** |

- Every new reservation is checked against money spent **plus money already held** by running jobs: total, category and provider.
- Alerts are recorded at 50%, 80% and 95% (`GET /api/budget`). They are visible in the API only; nothing emails you.
- When the total is used up, customer-funded jobs pause too, because a billed failure would fall on you.
- Customer wallets are prepaid and separate. They are credited only by an administrator call that states the payment was verified server-side. **No payment processor is connected**; that is for you to add.
- The caps cover what goes through this ledger. Costs billed elsewhere (a server you rent, a domain) are not seen unless you record them, so also set a billing limit with each provider.

The ledger is SQLite (`studio-data/ledger.sqlite`), in whole micro-dollars, with immediate transactions. Tests race 40 reservations from 4 processes against the cap.

## Turning on a render worker

`server/worker.mjs` is a working reference worker. It runs the same engine, so output and quality checks are identical. Today it renders on the CPU; GPU encoding is detected but not used.

```bash
# on the worker machine (put HTTPS in front of it)
ACS_WORKER_TOKEN=<16+ characters> ACS_WORKER_IDLE_SECONDS=120 ACS_WORKSPACE=/data npm run worker
# on the studio
ACS_LOCAL_ONLY=0 ACS_API_TOKEN=… ACS_WORKER_URL=https://… ACS_WORKER_TOKEN=… ACS_WORKER_USD_PER_SECOND=<its real price> npm run studio
```

Then approve it with its own monthly cap: `POST /api/providers/http-worker/approve {"monthlyCap": 5000000}` ($5).

**Worker contract:** `POST /render` with `Authorization: Bearer`, `Idempotency-Key` and `{brief, quality, maxSeconds, assets: [{path, data}]}` returns the MP4 and `X-Billed-Seconds`. Errors also carry `X-Billed-Seconds`. Only media named in the brief is sent. With `ACS_WORKER_IDLE_SECONDS` set, the worker exits when idle so a scale-to-zero host stops billing.

Not measured: real cloud prices, start-up time or speed. Benchmark a worker before you set customer prices. For a target margin *m* on direct cost *C*, the minimum net price is *C / (1 − m)*, before payment fees and tax.

## Access

- **Scopes:** `read`, `render`, `spend`, `admin`. Create a key with `npm run keys -- create --name torchgrowth --scopes read,render`; it is shown once and only a hash is kept.
- Budgets, providers, wallets, keys, webhooks and cleanup need `admin` (the master `ACS_API_TOKEN` has it).
- The server refuses to listen beyond this machine without a token, and refuses cross-site browser requests.
- **One workspace per tenant** (`ACS_WORKSPACE`): run one server per customer. Files, caches, keys, wallet and ledger are then separate. One server does not host several customers.

## Integrating another app (SDK)

```js
import { Studio, verifyWebhook } from "ai-commercial-studio/sdk";   // server-side only
const studio = new Studio({ baseUrl: "http://127.0.0.1:4317", apiKey: process.env.STUDIO_KEY });
const job = await studio.produce(brief, "final");
const done = await studio.wait(job.id);
```

Webhooks (`POST /api/webhooks`, admin) send `job.done`, `job.failed` and `job.cancelled`, signed with HMAC-SHA256; check them with `verifyWebhook()`. Each is tried 3 times.

## Retention

`npm run cleanup -- --days 30` lists old previews and unused cache entries; add `--apply` to remove them. It never runs by itself and never touches your originals, projects or final videos.
