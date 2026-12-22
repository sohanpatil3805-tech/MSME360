# Presentation Assets

## Slides

| No. | Title | Content | Picture |
| --- | --- | --- | --- |
| 1 | MSME360 | "See the problem before the payment is due." Team names | Logo from `frontend/public/favicon.svg` |
| 2 | The problem | Records in many places, late warnings, decisions without a check | None |
| 3 | Our solution | Health, warnings, actions, "what if" | Dashboard |
| 4 | Who it is for | Owners, accountants and staff | None |
| 5 | Healthy and in trouble | Ratnagiri: health 83, stress 12. Vidarbha: health 17, stress 71.7. Say that both are fictional | Two dashboards |
| 6 | Explained scores | Six components, evidence for each | Financial Health |
| 7 | Warnings and actions | Ten indicators and a sorted list of actions | Stress Radar, Cashflow Rescue |
| 8 | Digital Twin | Test a decision without changing records | Scenario comparison |
| 9 | How it works | Architecture and data flow | Diagrams G and J in [HACKATHON_SUBMISSION_PACKAGE.md](./HACKATHON_SUBMISSION_PACKAGE.md) |
| 10 | Honest by design | No guessed cash balance, not a credit score, low confidence is shown | Cash balance card |
| 11 | Limits and next steps | Section Q of the submission package | None |

## Screenshots to take

Use a window of 1280 x 800 and the demo data of 22 December 2026.

| File name | Page | Business |
| --- | --- | --- |
| `01-dashboard-healthy.png` | `/dashboard` | Ratnagiri Harvest Foods |
| `02-dashboard-stressed.png` | `/dashboard` | Vidarbha Looms & Textiles |
| `03-analytics.png` | `/analytics` | Ratnagiri Harvest Foods |
| `04-health.png` | `/intelligence/financial-health` | Ratnagiri Harvest Foods |
| `05-passport.png` | `/credit-passport` | Ratnagiri Harvest Foods |
| `06-stress.png` | `/intelligence/stress-radar` | Vidarbha Looms & Textiles |
| `07-rescue.png` | `/intelligence/cashflow-rescue` | Vidarbha Looms & Textiles |
| `08-twin.png` | `/intelligence/digital-twin` after a simulation | Ratnagiri Harvest Foods |
| `09-growth.png` | `/intelligence/growth-advisor` | Ratnagiri Harvest Foods |
| `10-mobile.png` | `/dashboard` at 375 pixels | Ratnagiri Harvest Foods |

The demo owner's address is visible in the menu. It is a fictional address.

## Technical points to mention

- Money uses exact decimal numbers.
- The calculation code is separate from the web code and has its own tests.
- A test builds one business from registration to growth advice and checks that all pages agree.
- A test calls every business address as another user.

## Do not say

- That the score predicts loan approval
- That the results use AI or machine learning
- That the app reads bank accounts or PDF files
- Numbers of users or customers, because there are none yet

## Video scenes

The scenes and times are in [DEMO_SCRIPT.md](./DEMO_SCRIPT.md).
