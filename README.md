# Saathi

A voice-first visit logger for ASHA health workers in Maharashtra, India. The worker speaks, and Saathi records the visit, so there is less typing in the field.

Plain HTML, CSS and JavaScript, served by nginx in Docker. No npm, no build tools, no frameworks, no `.env` file and no secret keys.

> Status: skeleton only. The mic button is not functional yet.

## Run

```
docker compose up --build
```

Then open http://localhost:3000

Stop it with `docker compose down`.
