// C++ validation bridge for the Node.js backend.
//
// This file REUSES the original console application's validation functions by
// including `../student.cpp` unchanged. The original `main` is only renamed so
// it does not clash with the bridge entry point; no original source is edited.

#include <cmath>
#include <cstdlib>
#include <iostream>
#include <string>

#define main original_student_console_main
#include "../student.cpp"
#undef main

namespace {

bool parseInteger(const std::string& value, long long& output) {
    try {
        std::size_t consumed = 0;
        output = std::stoll(value, &consumed);
        return consumed == value.length();
    } catch (...) {
        return false;
    }
}

bool parseDecimal(const std::string& value, double& output) {
    try {
        std::size_t consumed = 0;
        output = std::stod(value, &consumed);
        return consumed == value.length() && std::isfinite(output);
    } catch (...) {
        return false;
    }
}

void result(const std::string& command, bool ok) {
    std::cout << command << ' ' << (ok ? '1' : '0') << '\n';
}

}  // namespace

// Line-oriented protocol (one command and its arguments per line):
//   ping
//   email <value>
//   roll <value>
//   contact <value>
//   mark <value> <min> <max>
//   version
//
// Responses are "<command> 1" or "<command> 0" so the backend can never
// accidentally treat a human-readable message as a validation result.
int main() {
    std::ios::sync_with_stdio(false);
    std::cin.tie(nullptr);

    std::string command;
    while (std::cin >> command) {
        if (command == "ping") {
            std::cout << "pong\n";
        } else if (command == "version") {
            std::cout << "version 1.0.0\n";
        } else if (command == "email") {
            std::string value;
            std::cin >> value;
            result(command, isValidEmail(value));
        } else if (command == "roll") {
            std::string value;
            std::cin >> value;
            result(command, isValidRollNo(value));
        } else if (command == "contact") {
            std::string value;
            std::cin >> value;
            long long contact = 0;
            result(command, parseInteger(value, contact) && isValidContactNo(contact));
        } else if (command == "mark") {
            std::string value;
            double minimum = 0;
            double maximum = 100;
            std::cin >> value >> minimum >> maximum;
            double mark = 0;
            result(command, parseDecimal(value, mark) && minimum <= maximum &&
                                mark >= minimum && mark <= maximum);
        } else {
            std::cout << "unknown 0\n";
        }
        std::cout.flush();
    }
    return 0;
}
