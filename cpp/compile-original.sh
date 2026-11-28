#!/usr/bin/env bash
# Compile the untouched original console program for regression testing.
set -euo pipefail
cd "$(dirname "$0")/.."
mkdir -p cpp/build
c++ -std=c++17 -O2 -o cpp/build/student_original student.cpp
printf 'Built cpp/build/student_original (original student.cpp is unchanged)\n'
