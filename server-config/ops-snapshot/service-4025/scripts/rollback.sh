#!/usr/bin/env bash
pm2 delete orbit-research-experts || true
echo 'Stopped. Existing Orbit was not modified.'
