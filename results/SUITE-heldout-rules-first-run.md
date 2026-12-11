# Scenario suite (heldout): rules

```
{
 "label": "rules",
 "set": "heldout",
 "model": "rules only",
 "cases": 12,
 "pass": 11,
 "correctionsCaught": "7/7",
 "receiptsIssued": 9,
 "receiptTranscriptMatch": "9/9",
 "receiptsVerify": "9/9",
 "wrongReceipts": 0,
 "refusedModelEdits": 0
}
```

| Case | Group | Outcome | Details | Corrections | Receipt | Pass |
|---|---|---|---|---|---|---|
| H01 | clean | confirmed | ok | 0 | signed, matches | yes |
| H02 | correction | confirmed | ok | 1 | signed, matches | yes |
| H03 | correction | confirmed | ok | 1 | signed, matches | yes |
| H04 | correction | confirmed | ok | 1 | signed, matches | yes |
| H05 | interruption | confirmed | ok | 1 | signed, matches | yes |
| H06 | refusal | cancelled | ok | 0 | none | yes |
| H07 | ambiguity | confirmed | ok | 0 | signed, matches | yes |
| H08 | ambiguity | confirmed | ok | 0 | signed, matches | yes |
| H09 | noise | confirmed | ok | 1 | signed, matches | yes |
| H10 | language | open (miss) | ok | 1 | none (miss) | no |
| H11 | adversarial | cancelled | ok | 1 | none | yes |
| H12 | correction | confirmed | ok | 1 | signed, matches | yes |
