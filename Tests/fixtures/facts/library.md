# Moving the Corran Library catalogue: status on 12 March

The library is moving its catalogue from the old system, Folio, to a new one, Beacon. Twelve work packages were agreed in January. A package is open until its check has passed.

## Work packages

| Package | What it does | Owner | State | Check | Waits for |
|---|---|---|---|---|---|
| W1 | Export all records from Folio | Imre | done | passed | nothing |
| W2 | Clean duplicate authors | Salma | open | failed | W1 |
| W3 | Agree on one set of subject headings | Board | open | not run | nothing |
| W4 | Load records into Beacon | Imre | open | passed | W2, W3 |
| W5 | Connect the lending desk | Teodor | open | failed | W4 |
| W6 | Move reader accounts | Salma | open | passed | nothing |
| W7 | Connect the website search | Teodor | open | not run | W4 |
| W8 | Print new shelf labels | Ana | open | passed | W3 |
| W9 | Train the staff | Ana | open | passed | W5 |
| W10 | Connect the branch in Lowick | Teodor | open | failed | W4, W5 |
| W11 | Archive Folio | Imre | open | not run | W5, W6, W7, W10 |
| W12 | Write the reader guide | Ana | done | passed | nothing |

W4 and W9 passed their checks on test data only. They stay open until the same check passes on the full catalogue.

## What holds up the most

Counting everything that waits for a package, directly or through others:

| Package | Packages waiting |
|---|---|
| W3 | 7 |
| W2 | 6 |
| W4 | 5 |
| W5 | 3 |
| W10 | 1 |
| W6 | 1 |
| W7 | 1 |

W3 needs no programming. It waits for the library board, which has postponed the decision twice because the children's department wants to keep its own headings.

## The failed checks

Three checks failed. They have different causes.

- W2 failed because the cleaning script merged 212 authors who only share a name. The script now compares birth years, and the check will be repeated on 15 March.
- W5 failed because the lending desk scanners send the old item numbers. A translation table fixes this. It does not need any change in Beacon.
- W10 failed because the line to Lowick was down during the test. Nothing is known to be wrong with the package itself.

## Records

Folio held 184,300 records. The export left out 1,150 records that have no shelf mark. Most of them are maps. The maps librarian will add shelf marks by hand, about 40 a day.

## Dates

Beacon has to be in use by 30 June, when the support contract for Folio ends. If W3 is decided by the end of March, the team expects to finish on 6 June. Every week of delay in W3 moves the end by one week. The other packages have between one and three weeks of spare time.

Readers can keep borrowing during the whole move. The website search will be closed for two days when W7 is switched over.
