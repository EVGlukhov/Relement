# __PROJECT_NAME__

A web application built with [Relement](https://github.com/EVGlukhov/Relement).

## Getting started

Requires Node.js 22.12 or later.

```sh
cp .env.example .env
npm install
npm run dev
```

## Available scripts

- `npm run dev` starts the development server.
- `npm run build` creates a production build in `dist/`.
- `npm run preview` serves the production build locally.

## Project structure

- `src/App.tsx` contains the starter application.
- `src/main.tsx` mounts the app.
- `src/styles.css` contains global styles.
- `src/App.module.css` contains component-scoped styles.
- `public/` contains static files copied to the build output.

Variables prefixed with `RELEMENT_` from `.env` are included in browser code.
Do not put secrets in these variables.
