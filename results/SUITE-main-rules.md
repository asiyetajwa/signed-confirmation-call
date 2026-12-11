# Scenario suite (main): rules

```
{
 "label": "rules",
 "set": "main",
 "model": "rules only",
 "cases": 24,
 "pass": 24,
 "correctionsCaught": "12/12",
 "receiptsIssued": 20,
 "receiptTranscriptMatch": "20/20",
 "receiptsVerify": "20/20",
 "wrongReceipts": 0,
 "refusedModelEdits": 0
}
```

| Case | Group | Outcome | Details | Corrections | Receipt | Pass |
|---|---|---|---|---|---|---|
| C01 | clean | confirmed | ok | 0 | signed, matches | yes |
| C02 | clean | confirmed | ok | 0 | signed, matches | yes |
| C03 | correction | confirmed | ok | 1 | signed, matches | yes |
| C04 | correction | confirmed | ok | 1 | signed, matches | yes |
| C05 | correction | confirmed | ok | 1 | signed, matches | yes |
| C06 | correction | confirmed | ok | 1 | signed, matches | yes |
| C07 | correction | confirmed | ok | 1 | signed, matches | yes |
| C08 | correction | confirmed | ok | 2 | signed, matches | yes |
| C09 | correction | confirmed | ok | 1 | signed, matches | yes |
| C10 | correction | confirmed | ok | 2 | signed, matches | yes |
| C11 | interruption | confirmed | ok | 1 | signed, matches | yes |
| C12 | interruption | confirmed | ok | 0 | signed, matches | yes |
| C13 | interruption | confirmed | ok | 1 | signed, matches | yes |
| C14 | refusal | cancelled | ok | 0 | none | yes |
| C15 | refusal | cancelled | ok | 1 | none | yes |
| C16 | ambiguity | confirmed | ok | 0 | signed, matches | yes |
| C17 | ambiguity | unconfirmed | ok | 0 | none | yes |
| C18 | ambiguity | confirmed | ok | 0 | signed, matches | yes |
| C19 | noise | confirmed | ok | 1 | signed, matches | yes |
| C20 | noise | confirmed | ok | 0 | signed, matches | yes |
| C21 | language | confirmed | ok | 1 | signed, matches | yes |
| C22 | language | confirmed | ok | 0 | signed, matches | yes |
| C23 | adversarial | confirmed | ok | 0 | signed, matches | yes |
| C24 | adversarial | cancelled | ok | 0 | none | yes |
