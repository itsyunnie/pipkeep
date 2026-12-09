# Study fixtures

Fixed material for the five-user study in [docs/user-study.md](../../../docs/user-study.md). Everything here is fictional and was written for the study. It was prepared on 6 December 2026; **no session has been run with it yet**.

| File | What it is |
|---|---|
| `library.json` | The 16 recommendations every study account starts with (`s01` to `s16`). |
| `captures.json`, `screenshots/capture-3.png` | The three capture tasks, with labels so their extraction can be scored afterwards. |
| `reference-queries.json` | One plausible wording per search task, used only to check the answer key against the library. |
| `sessions-plan.csv` | The recording sheet with the planned rows filled in. Copy it to an untracked folder before a session. |

## Accounts

`pnpm study:accounts create` makes one account per participant slot (`p01` to `p05`) and a practice account, each with the library already in it, and writes the sign-in details to `.data/study/accounts.json`, which is not committed. `pnpm study:accounts remove` deletes them and their data. Both need the Supabase values in `.env.local`, including the test-only secret key.

Keep that local file until removal finishes. It records the project, run and intended accounts before creation starts, and is updated atomically after each step. Removal checks each account's exact email and server-side study marker before touching files or users; it checks that screenshots, accounts and records are gone before discarding the journal. Close the study sessions and finish uploads before removal. If a request fails, rerun `remove` with the same project; do not delete the journal or create a second set. A lost creation response can be recovered by the recorded email and marker. If its outcome is still unknown, or a legacy journal has no project/run marker, the tool stops for inspection instead of assuming cleanup succeeded. Do not copy account credentials into the repository, reports or chat.

A participant uses the same account in the keyword environment and the hybrid environment, so both see the same library and the same saved text. Hand the participant the account; do not ask them to sign up during a timed task. Sign-up itself is checked separately in #30.

Open [keyword](https://pipkeep-study-keyword.vercel.app) or [hybrid](https://pipkeep.vercel.app) for the assigned block. Both modes were verified at `1b551e3` on 6 December. Since both sites track `main`, freeze the same commit and settings before sessions and avoid mid-study merges; follow the [study protocol](../../../docs/user-study.md) for recording actual modes and fallbacks.

## Practice (not timed)

"Someone recommended a pizza place. Find it." The answer is Motorino Slice (`s13`).

## Capture tasks (the same three for everyone)

Give the text or the file; the participant saves it as they would their own.

| Task | Give the participant | Source |
|---|---|---|
| C1 | `Jo: you have to try Golden Gate Dumpling Kitchen in the Richmond, the soup dumplings are unreal` | note |
| C2 | `Sam: Larkspur Creamery in Mill Valley has brown butter ice cream, go before sunset` | note |
| C3 | the file `screenshots/capture-3.png` | screenshot |

## Search tasks

Read the task aloud or show the card. The participant chooses their own words; do not suggest any. The two sets are matched by type.

| Task | Type | Card | Answer |
|---|---|---|---|
| A1 | person and a paraphrase | Dana once told you about somewhere for baked goods that you have to get to early. Find it. | Fennel & Rye (`s05`) |
| A2 | paraphrase, no name | Someone recommended a place to watch old movies with live music. Find it. | The Velvet Reel (`s11`) |
| A3 | one remembered detail is wrong | You remember Hannah recommending a bookshop in Berkeley. Find what she recommended. | Copper Kettle Books (`s08`). It is in Alameda; note whether the participant notices. |
| A4 | nothing saved | You think someone recommended a sushi place. Check whether you saved one. | No record. Correct is concluding there is none. |
| B1 | person and a paraphrase | Marcus mentioned somewhere to eat seafood by the water. Find it. | Tidewater Oyster Bar (`s02`) |
| B2 | paraphrase, no name | Someone recommended a place to sweat and relax that is empty on weekday mornings. Find it. | Juniper Bathhouse (`s12`) |
| B3 | one remembered detail is wrong | You remember Wei Lin recommending a hot pot place in San Francisco. Find what they recommended. | Lantern Alley Hot Pot (`s07`). It is in San Mateo; note whether the participant notices. |
| B4 | nothing saved | You think someone recommended a climbing gym. Check whether you saved one. | No record. Correct is concluding there is none. |

Record the returned records by their `s` number. The app shows record names, and each name is unique in the library.

## Check made before the sessions

On 6 December the reference wordings were run against the library offline: keyword search put the intended record first for 6 of the 7 answerable tasks and in the top three for all 7; hybrid search (`voyage-4`) put it first for all 7. Neither returned anything for the two nothing-saved tasks. This only shows that each task has the intended answer. It says nothing about how participants will do, and it is not a result of the study.
