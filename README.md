# RoboCup Game

A head-to-head robot-soccer game, spun off from the [robocup-sim](https://github.com/Tareq0267/robocup-sim)
simulator. Configure both teams' robots, then watch them battle it out in a timed match with
auto-goal detection and a live scoreboard.

This repo shares the sim's physics/AI engine as its foundation and layers a game experience on top:
a pre-match setup screen (Easy / Advanced parameter modes for both teams), a "3… 2… 1… GO!"
countdown, and a win screen.

## Development

```bash
npm install
npm run dev      # start the dev server
npm run build    # type-check + production build
npm run preview  # preview the production build
npm run lint
```

Built with React + TypeScript + Vite + Tailwind CSS. Deploys to Vercel (Vite is auto-detected — no
extra config needed).
