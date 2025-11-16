# Makefile
.PHONY: up down logs shell test lint

up:
\tdocker compose -f ops/compose/docker-compose.dev.yml up -d --build

down:
\tdocker compose -f ops/compose/docker-compose.dev.yml down -v

logs:
\tdocker compose -f ops/compose/docker-compose.dev.yml logs -f

shell-backend:
\tdocker compose -f ops/compose/docker-compose.dev.yml exec backend bash

shell-frontend:
\tdocker compose -f ops/compose/docker-compose.dev.yml exec frontend sh

test:
\tdocker compose -f ops/compose/docker-compose.dev.yml exec backend pytest

lint:
\tnpx eslint ./frontend/src && black ./backend && flake8 ./backend
