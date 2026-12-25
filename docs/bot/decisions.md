# Bot decisions

Keep rationale, constraints, and tournament rules that code alone cannot explain
here. Preserve explicit rules where a bug could be mistaken for policy. Command
usage belongs in [commands](commands.md), and open questions in
[plans](plans/README.md).

## Rewrite scope

CrossaintBot commit
[`208931988f52`](https://github.com/BoboTheFlyngBox/CrossaintBot/tree/208931988f5240874da4ab4f0e5b64f1e6478f43)
is the reference for explicitly retained behavior, not the whole rewrite's spec.
Keep its seed points formula and signup review workflow. Championships,
best-of-three reporting and review, and z-scores are excluded.

General movement uses rolling percentages under the rules below. Do not infer
additional movement rules from the old bot.

## Participation

Order registration messages by the unrounded average of the latest two saved
percentages, highest first, with no history last. Break ties by current-season
peak Elo captured at registration, falling back to saved current Elo when peak
Elo is unavailable, then Minecraft name.

A played DNF counts as participation; a missed match does not. Players who have
not played remain registered so they can join later rounds. Imports and
finalization must not unregister them.

The first successful import closes self-service registration. Hosts cannot reopen
registration while imported matches remain; late additions use `/admin_reg`.
Clearing all imported matches allows a host to reopen registration manually.

Each competition has its own host account. Explicit match selection remains
available because the host may have played an unrelated game more recently.

Leagues with a post-first-completion window (currently Leagues 1–3) compute each
match's effective time limit as the fastest completion in the Ranked match plus
that league's offset, capped at the competition's max time limit (or the max
time limit if nobody finishes). Re-importing a match recomputes its time limit,
and DNFs and misses count at each match's effective time limit toward weekly
averages. Manual per-player time editing (`/edit`) is intentionally omitted
because Ranked's private-room countdown cannot be retroactively altered.

Late host registration fetches every earlier imported Ranked match before saving
anything. Registration and all match replacements then commit together; if a
fetch or replacement fails, none of them are saved. Re-import each match with the
full current registration count so a late player who played receives their
result and everyone's placements and points reflect that player. Earlier matches
the player missed count at their time limits toward their average; only players
who participate appear in the standings.

## Player identity and registration

Identity is the guild and Discord ID together. Each Minecraft UUID belongs to
only one player per guild. A challenge account requires a separate Discord
account; Minecraft name changes never change identity.

A player locked out of Discord recovers their membership by linking a new Discord
account to their Minecraft account on Ranked and using `/signup`. This moves the
player automatically, without host review, because Ranked's link proves account
ownership and history is unchanged. It is blocked while the old account has a
registration in an active or not-yet-relegated current-week competition, and
rejected players stay rejected. Banned players can also use this; hosts accept
that and handle it manually. Earlier registration snapshots keep the old Discord ID.

No bulk role import or legacy player-data backfill is required; the rewrite targets
fresh databases.

When a player with exactly one configured league role uses `/signup`, `/me`,
`/twitch`, or `/pronouns` without a saved account, save their linked Ranked
account and adopt that role as their active league. Do not change an existing
account through this path. Players without a role use the reviewed signup flow.

Streaming is opt-in per competition. Only streaming registrations include Twitch
usernames in exports.

Normal registration adopts the player's single matching league role.
`/admin_reg` also adopts a matching role when the player has no saved membership,
and can register after registration closes. Existing saved membership must match
the role and league. It has no force option. Use `/assign` to resolve league
mismatches before registering.

The optional current week role tracks registration until the competition ends.
Unregistering keeps it if another registration remains. `/em` removes it;
`/unend` deliberately does not restore it. Role failures do not undo saved changes.

Manual assignment preserves the account but clears percentage history when the
league changes, unless the host explicitly chooses to preserve it. Assignments
are blocked while the current account has participated in a competition that has
not used `/relegate`, including played DNFs. Registration alone does not block
assignment. Same-league assignments preserve history.
Stale signup reviews must not overwrite membership activated through registration
or assignment.

`/admin_unreg` removes one registration from an active competition, even after
matches have been imported. Remove that player's match results and recalculate
each imported match's placements and points as if they had never registered.
The command does not ban the player from registering again. Test-player cleanup
must preserve regular players and registration snapshots in other competitions.

## Account migration

Account changes require player confirmation and host approval. Host review makes
repeated switches visible instead of allowing self-service history resets.
Reject destinations owned by another player and block migration during any active
competition registration. Recheck ownership, registration, and the Ranked link
at approval.

Approval preserves membership but clears retained percentages. The new pairing
starts with no history, not zero percentages. Old competition snapshots and
published results never transfer. Account versions keep those histories separate
even when a player returns to an earlier UUID; weekly finalization must retain
percentages only for the current version.

Keep migration audit history through later migrations and history resets so
hosts can see repeated switches. Rejected requests are not completed changes.

## Weekly finalization

Only `/relegate` appends percentage history. Keep at most three entries, each with
its week and league. Staying appends the actual current percentage. Promotion
clears all history. Automatic demotion replaces all history with one 85% entry
for the current week and league. This bonus gives no immunity or cooldown, and
manual assignment does not grant it.

Missing the entire competition leaves history unchanged. Skipped weeks neither
count as zero nor consume a slot; calendar age does not expire an entry. No
history is distinct from 0%.

Published history belongs in Convex; add no separate local results-history table.

Movement finalization and week cleanup are separate, deliberate host actions.
Cleanup requires every competition to have used `/relegate`, unless explicitly
forced. It preserves players, percentage history, and Discord messages.

Before writing, `/relegate` checks every configured league. Without `force`, a
missing current-week competition or any active competition blocks the whole
operation. With `force`, skip those leagues. Process only ended competitions for
the stored guild week, once each, including empty competitions. A later run can
finish previously skipped leagues.

Calculate every eligible league before changing memberships, and save all
movements and history together. Preserve the movement decisions and averages from
before history resets or the 85% replacement so later displays cannot change the
recorded outcome.

An old account snapshot uses no history from the new account version and cannot
change that account's membership or history. Its competition decision remains on
the registration. `/unend` and result changes are blocked after relegation.

Saved movement is authoritative even if Discord role updates fail. Hosts correct
failed roles manually; repeating finalization must not reapply movement. Test
players do not receive Discord role updates.

Role updates touch only league roles and remove the previous role before adding
the new one. A failed addition therefore leaves no role instead of a wrong one.

## League movement

Weekly order is points descending, average time ascending, then Minecraft name
alphabetical. For positive-point rank `r` among `S` positive-point players, the
current percentage is `100 * (S - r + 1) / S`. All zero-point participants get 0%.
Five scoring players therefore receive 100%, 80%, 60%, 40%, and 20%.

Average the unstored current percentage with the latest two saved percentages.
Use only available entries, with no minimum history or zero padding. Compare
unrounded values and round only for display. Break equal movement averages by
final weekly placement.

Each promotion and demotion quota is `Math.round(participants * 0.15)`. Count only
registered players who played, including played DNFs. Players who missed the
entire competition are ineligible even if they have saved history. The weekly
winner occupies one promotion slot; fill the remaining slots by movement average.
Demote every eligible player with a zero rolling percentage average, even if
that exceeds the quota. If fewer have zero averages, fill the remaining quota
from the bottom of the ranking. Exclude promoted players. League 1
cannot promote, and League 6 cannot demote.

For tiny fields, a rounded quota of zero adds no quota-based movements; the
zero-average demotion rule still applies. An all-zero field uses the
existing weekly order to select its winner. These are implementation defaults
for cases without a separate tournament policy.

League 7 is retired. Its remaining players moved to League 6 with cleared
history, and League 6 is the lowest league.

The final leaderboard previews the same movement calculation used by relegation
without changing membership or history. After finalization, it uses the saved
decisions.

## Website publication

After a successful local save, start website writes in save order before waiting
for Discord work. Finish roles, messages, and the command reply without waiting
for the website, then report failures privately and in the log. A timeout can
leave the remote outcome unknown.

Do not store backend calls, pause publication, or retry failed or unsent calls.
A failed update can cause later updates to fail or leave the website incomplete.
This is an accepted limitation. The owner can copy SQLite before `/advance_week`
and use it for manual repair; hosts do not need a recovery workflow. Website
availability must not block week advancement. Development and production guilds
publish to separate Convex deployments.

Keep each registration's final percentage in SQLite for manual repairs, and
rolling percentage history in Convex for player statistics. Its average can
differ from the average used to decide a completed week's movement, particularly
after a promotion clears history or a demotion replaces it with one 85% entry.

At this event's scale, use straightforward queries without arbitrary row-count
cutoffs or separate large-roster paths.

The website treats Minecraft accounts independently of Discord identity.
Migration creates or updates the destination account and clears rolling
percentage history for both accounts. Published match results and historical
registration percentages remain intact; the old account keeps its last known
league. A return to that account updates its league without a promotion record.

Ending publishes a percentage and movement preview; reopening removes it.
Relegation publishes final movement and marks the competition done.
