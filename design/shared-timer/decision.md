# Shared timer: decision

Feedback: in a room, each device showed its own clock, so the times drifted
apart. The board never drifted, because it is an order-independent event
fold. Now the clock is one too.

## Model (packages/core/src/timer.ts)

- The clock is a log of events: `Run`, `Pause{reason}` and
  `Set{elapsedMs, running}` (for Start over, and for bringing a solo clock into
  a room). Each event has an id, a time `at` and an actor.
- State is a fold over the events sorted by `at`, so it doesn't depend on the
  order they arrive in. Duplicate ids count once.
- **The room server stamps `at` with its own clock**, keeps stamps strictly
  increasing, and drops requests that would change nothing (Run while
  running, Pause while paused). Every timer message carries the server's
  `now`. Each device keeps `offset = now − Date.now()` and reads the clock at
  `Date.now() + offset`, so skewed device clocks don't matter. What's left is
  one-way latency, well under a second.
- Solo, the device does the server's job with its own clock: same fold, same
  rules, offset 0.

## Rules

| Situation | What happens |
|---|---|
| Someone taps pause | Everyone pauses. For the others, the pause cover says "Sam paused." |
| Someone taps resume | Everyone resumes. The others see "Sam resumed." Anyone can resume any pause. |
| One person backgrounds the app or goes quiet | Nothing changes for the others; their clock keeps running. |
| Everyone backgrounds the app (or one backgrounds and the rest leave) | The room pauses itself (`away`). The cover says "Paused while everyone was away." |
| Someone comes back within 5 s of that | It resumes by itself, the same as solo. |
| Everyone goes quiet for 5 minutes (setting) | The room pauses itself (`idle`) and stays paused until someone resumes it. The cover says "Paused after 5 quiet minutes." |
| The last member leaves (closes the puzzle, loses the connection) | The room pauses itself (`left`). |
| Someone rejoins after that | It resumes by itself, like reopening a solo puzzle. |
| Solved | Each device sends `Pause{solved}` when it sees the solved board; the first one counts. Nothing resumes it. |
| Start over | `Set{0, running}`: everyone starts again from 0:00. |
| Late joiner or reconnect | Welcome carries the whole clock log and the server's time, so they see the same time as everyone else. |
| Solo game becomes a room | The creator's Hello carries its clock (`elapsedMs`, `running`), and the server seeds the new room with a `Set`. After that the room's clock wins: a joiner's own saved time is ignored. |
| Pause or resume while the room can't be reached | It shows on your device only, and is dropped when the room's clock arrives on reconnect: the room wins. If you were the only one there, the room had already paused when you dropped. |
| Leaving the room | Your device keeps counting on its own from where the room's clock was. |
| Server without the shared clock (older build) | Its Welcome has no `timer`, so the app keeps its own clock as before. |

"Active" means the app is in the foreground and has been touched in the
last 5 minutes (or idle pause is off). Devices report it with an
`Active{active, reason}` message and in Hello. The server counts active
members; core's `autoTimer` decides from that count.

## UI

There is no new screen. The pause cover's old line, "Sam is still
solving.", would now be false, so it is replaced by the notice above. Your
own pauses get no notice, and neither does a solo "away" pause (same as
before). A snackbar announces a resume made by someone else, since by then the cover is gone.
