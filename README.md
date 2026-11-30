# Sleeve Fit Lab

A free, English-language fitting test for adults crocheting one drop-shoulder sleeve. It uses blocked gauge and actual measurements to estimate the finished fit, lay out paired shaping, and compare the result with real fabric. No pattern upload, payments, account, or build step.

## Run

```sh
python -m http.server 8000
node test/calc.test.js
```

Open http://localhost:8000. The files can be served directly by GitHub Pages. The calculator works locally; **stub requests to `https://formsubmit.co/ajax/**` in browser tests** to avoid sending test data.

## Submissions and launch

- The signup/plan and checkpoint forms send JSON to FormSubmit, configured by `FORM_ENDPOINT` in `app.js`. The organizer must activate this inbox on FormSubmit before inviting participants, verify delivery, then optionally swap the address for the hashed alias. If sending fails the plan still displays and the browser queues the submission for retry.
- Plan links contain a short project ID, not measurements or email. Plans only reopen in the browser where they were saved. Use the print/PDF button for a portable copy. Site data can be cleared with browser settings after the test.
- Replace `TEST_URL` in the [community drafts](docs/community-post-drafts.md) once the page is live. Do not post without the organizer's approval and any required community permission.

## Pass criterion

At least **5 of 8 distinct eligible crocheters** working with real project data reach checkpoint 1 and report actual rows and flat width within seven days. Out-of-tolerance measurements still count as evidence of reaching the checkpoint. An email, like, view, or plan generation does not count. Join reports to signup data by project ID, deduplicate resubmissions and participants, exclude internal or acquaintance tests, and record source. No conclusion if there are fewer than eight valid cases. Delete personal submissions after the test.
