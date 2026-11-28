#!/usr/bin/env bash
set -euo pipefail
cd "$(dirname "$0")/.."
mkdir -p cpp/build
c++ -std=c++17 -O2 -Wall -Wextra -o cpp/build/student_validator cpp/student_validator.cpp
printf 'Built cpp/build/student_validator\n'
