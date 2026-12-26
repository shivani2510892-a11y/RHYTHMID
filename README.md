# Rhythmid

**Learn it by ear. Pass it on. See what changes.**

Rhythmid is a practice studio for dance and movement teachers and their
students. A teacher records a phrase with their hands, students rehearse it at
home with feedback on every beat, and a family tree shows how the movement
changes as it is passed on.

Built for InnovArt 2027. It is an early prototype: see [Limits](#limits).

## Features

| Feature | What it does |
|---|---|
| Teach, Learn, Perform | Record a phrase, copy a "ghost" of the teacher, then perform it in time |
| **Hands control the music** | The music is clear when your hands match and muffled when they drift |
| **Gesture Family Tree** | Shows who learned from whom and which finger has drifted |
| **Sacred and free fingers** | The teacher marks what must be exact and what is personal style |
| Spot the Mistake | A no-camera game: find the one finger that is wrong |
| Teacher's voice | The teacher's recorded correction plays when a student slips |
| Drift time-lapse | Animates one gesture changing across generations |
| Coach notes | Finger accuracy, timing advice and a half-speed loop of the weakest beats |
| Beat finder | Finds the tempo of a song, a mic recording or your taps |
| Beat maker | Beats from a described scene or your own lyrics, with an editor |
| Progress report | A CSV file a student can send to the teacher |
| Sharing | Export and import lesson files |

## The journey

```mermaid
flowchart LR
    subgraph Teach
        A[Record a phrase] --> B[Mark sacred and free fingers]
        B --> C[Record spoken corrections]
    end
    subgraph Learn
        D[Spot the Mistake] --> E[Copy the ghost]
    end
    subgraph Perform
        F[Play it in time] --> G[Coach notes]
    end
    subgraph PassOn[Pass on]
        H[Family tree] --> I[Drift time-lapse]
    end
    Teach --> Learn --> Perform --> PassOn
```

## Sacred and free fingers

```mermaid
flowchart TD
    F{Is the finger<br/>marked sacred?}
    F -- Yes --> S[Scored, coached and<br/>counted as drift]
    F -- No --> P[Personal style:<br/>not scored]
```

## The learning loop

```mermaid
flowchart LR
    T([Teacher records a phrase]) --> L[Learn: copy the ghost<br/>one beat at a time]
    L --> P[Perform in time]
    P --> R{Score 75<br/>or more?}
    R -- No --> C[Coach notes and<br/>slow loop] --> P
    R -- Yes --> O([Pass it on:<br/>record from memory])
    O --> F[(Gesture Family Tree)]
    O -. next learner .-> L
```

## Hands control the music

```mermaid
flowchart LR
    W[Webcam frame] --> H[Find 21 points<br/>on each hand]
    H --> S[Compare shape, direction<br/>and place with the teacher]
    S --> M{Match score}
    M -- high --> Clear[Music plays clear]
    M -- low --> Muffled[Music sounds<br/>from another room]
    S --> G[Grade each beat:<br/>perfect, good or miss]
```

## Gesture Family Tree

Each new generation is measured against the **original**, so small changes that
add up over several teachers stay visible.

```mermaid
flowchart TD
    A([Generation 1<br/>Original teacher]) --> B([Generation 2<br/>Student A])
    A --> C([Generation 2<br/>Student B])
    B --> D([Generation 3<br/>Student of A])
    D -. compared with .-> A
```

The names above are illustrative. The app shows each person's likeness to the
original, the finger that moved most, and both hand shapes overlaid.

## From song to lesson

```mermaid
flowchart LR
    S[Song, mic or taps] --> B[Beat finder:<br/>tempo and first beat]
    X[Scene or lyrics] --> K[Beat maker]
    B --> Les[Lesson on that music]
    K --> Les
```

## Run it

Needs [Node.js](https://nodejs.org), a webcam and an internet connection (the
hand tracker loads from the web).

```
node serve.js
```

Open http://localhost:8000.

| Page | What it is |
|---|---|
| `index.html` | Landing page |
| `login.html` | Demo sign-in |
| `app.html` | Practice studio and Music lab |

## Five-minute demo

1. Continue as guest.
2. **Music lab:** describe a scene, press **Create**, then **Save beat**.
3. **Practice:** name a phrase, choose that beat, length 4, press **Record**.
4. Open **Teacher notes**: set one finger free and record a correction.
5. Try **Spot the mistake**.
6. **Learn** it, then **Perform** it. Move a finger out of place and listen.
7. Score 75 or more, press **Pass it on**, then play the **drift time-lapse**.

## Project layout

```mermaid
flowchart TD
    app[app.js<br/>screens] --> session[session.js<br/>timing and scoring]
    app --> lineage[lineage.js<br/>family tree]
    app --> quiz[quiz.js<br/>Spot the Mistake]
    app --> camera[camera.js<br/>hand tracking]
    app --> player[player.js<br/>music and muffling]
    app --> music[music-ui.js<br/>Music lab]
    app --> store[store.js<br/>browser storage]
    session --> score[score.js<br/>hand shape]
    lineage --> score
    music --> beat[beat.js<br/>tempo detection]
    music --> compose[compose.js<br/>beat making]
```

## Test

```
npm test
```

To ship a ready-made lesson with the site, export one and save it as
`lessons/starter.json`.

## Privacy

Video is processed in the browser and is not uploaded. Lessons hold hand
positions, the teacher's name, one small photo and any recorded corrections, and
all of these are included in exported files.

## Limits

- Hands only, not arms or body.
- Hands that cross, touch or hide fingers are tracked less reliably.
- Scoring has not been tested with students.
- Sign-in is a demo: accounts and lessons stay in one browser. It is not real
  security.
- The beat maker follows fixed rules. It is not generative AI and does not sing.
- Family tree changes can come from camera angle as well as from the dancer.

See [PRODUCT.md](PRODUCT.md) for who it is for and what comes next.
