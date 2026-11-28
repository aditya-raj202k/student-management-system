#include <iostream>
#include <fstream>
#include <cstdlib>
#include <string>
#include <regex>
#include <limits>
#include <sstream>

using namespace std;

// Constants
const string FILENAME = "studentRecord.txt";
const string TEMP_FILENAME = "tempRecord.txt";
const string DELIMITER = "|||";

// Email Validation Function
bool isValidEmail(const string& email) {
    const regex pattern(R"([a-zA-Z0-9._%+-]+@[a-zA-Z0-9.-]+\.[a-zA-Z]{2,})");
    return regex_match(email, pattern);
}

// Roll Number Validation Function
bool isValidRollNo(const string& roll_no) {
    const regex pattern(R"([A-Za-z0-9]{3,20})");
    return regex_match(roll_no, pattern);
}

// Contact Number Validation Function
bool isValidContactNo(long long int contact_no) {
    return (contact_no >= 1000000000 && contact_no <= 9999999999);
}

class Student {
private:
    string name, roll_no, course, address, email_id;
    long long int contact_no;
    float mark;

    void getValidContactNo() {
        while (true) {
            cout << "\tEnter Contact No (10 digits): ";
            cin >> contact_no;
            
            if (cin.fail()) {
                cin.clear();
                cin.ignore(numeric_limits<streamsize>::max(), '\n');
                cout << "\tInvalid input. Please enter numbers only.\n";
                continue;
            }
            
            if (isValidContactNo(contact_no)) {
                cin.ignore(numeric_limits<streamsize>::max(), '\n'); // Clean buffer
                break;
            }
            cout << "\tInvalid Contact Number! Please enter a valid 10-digit number.\n";
        }
    }

    // Helper helper function to cleanly parse a line into attributes
    bool parseLine(string line, string& s_name, string& s_roll, string& s_course, string& s_email, long long& s_contact, float& s_mark, string& s_address) {
        size_t pos = 0;
        string tokens[6];
        int field = 0;

        while ((pos = line.find(DELIMITER)) != string::npos && field < 6) {
            tokens[field++] = line.substr(0, pos);
            line.erase(0, pos + DELIMITER.length());
        }
        s_address = line; // The leftover segment is the address

        if (field < 6) return false; // Line data is corrupted or incomplete

        s_name = tokens[0];
        s_roll = tokens[1];
        s_course = tokens[2];
        s_email = tokens[3];
        try {
            s_contact = stoll(tokens[4]);
            s_mark = stof(tokens[5]);
        } catch (...) {
            return false; // Error conversion safety catch
        }
        return true;
    }

public:
    void menu();
    void insert();
    void display();
    void modify();
    void search();
    void deleteStudent();
};

// Menu Function
void Student::menu() {
    int choice;
    char x;

    while (true) {
        #ifdef _WIN32
            system("cls");
        #else
            system("clear");
        #endif
        
        cout << "\t\t\t-----------------------------\n";
        cout << "\t\t\t| STUDENT MANAGEMENT SYSTEM |\n";
        cout << "\t\t\t-----------------------------\n";
        cout << "\t\t\t 1. Add Student\n";
        cout << "\t\t\t 2. Search Student .\n";
        cout << "\t\t\t 3. Update Student mark\n";
        cout << "\t\t\t 4. Display All Student Details\n";
        cout << "\t\t\t 5. Delete Student Details\n";
        cout << "\t\t\t 6. Exit\n";
        cout << "\t\t\tChoose an Option: ";
        
        cin >> choice;
        if (cin.fail()) {
            cin.clear();
            cin.ignore(numeric_limits<streamsize>::max(), '\n');
            choice = 0; 
        }

        switch (choice) {
            case 1:
                do {
                    insert();
                    cout << "\n\t\t\t Add Another Student Record (Y/N): ";
                    cin >> x;
                    cin.ignore(numeric_limits<streamsize>::max(), '\n');
                } while (x == 'y' || x == 'Y');
                break;
            case 2: 
                search(); 
                cout << "\n\t\t\tPress Enter to continue...";
                cin.get();
                break;
            case 3: 
                modify(); 
                cout << "\n\t\t\tPress Enter to continue...";
                cin.ignore();
                cin.get();
                break;
            case 4: 
                display(); 
                cout << "\n\t\t\tPress Enter to continue...";
                cin.get();
                break;
            case 5: 
                deleteStudent(); 
                cout << "\n\t\t\tPress Enter to continue...";
                cin.ignore();
                cin.get();
                break;
            case 6:
                cout << "\n\t\t\t Exiting Program...\n";
                exit(0);
            default:
                cout << "\n\t\t\t Invalid Choice... Try Again.\n";
                cin.ignore();
                cin.get();
        }
    }
}

// Insert New Student Record
void Student::insert() {
    fstream file;
    
    cout << "\n\tEnter Name: ";
    cin.ignore();
    getline(cin, name);
    
    do {
        cout << "\tEnter Roll No.: ";
        getline(cin, roll_no);
        if (!isValidRollNo(roll_no)) {
            cout << "\tInvalid Roll Number! Try Again.\n";
        }
    } while (!isValidRollNo(roll_no));

    cout << "\tEnter Course: ";
    getline(cin, course);

    do {
        cout << "\tEnter Email Id (name@gmail.com): ";
        getline(cin, email_id);
        if (!isValidEmail(email_id)) {
            cout << "\tInvalid Email! Try Again.\n";
        }
    } while (!isValidEmail(email_id));

    getValidContactNo();

    while (true) {
        cout << "\tEnter Mark: ";
        cin >> mark;
        if (!cin.fail()) {
            cin.ignore(numeric_limits<streamsize>::max(), '\n');
            break;
        }
        cin.clear();
        cin.ignore(numeric_limits<streamsize>::max(), '\n');
        cout << "\tInvalid entry. Enter a valid decimal numeric score.\n";
    }

    cout << "\tEnter Address: ";
    getline(cin, address);

    file.open(FILENAME, ios::app);
    if (!file) {
        cout << "\n\tError opening file for writing!\n";
        return;
    }
    
    file << name << DELIMITER << roll_no << DELIMITER << course << DELIMITER 
         << email_id << DELIMITER << contact_no << DELIMITER << mark << DELIMITER << address << "\n";
    file.close();
    
    cout << "\n\t\t\tRecord Added Successfully!\n";
}

// Display All Student Records
void Student::display() {
    fstream file;
    file.open(FILENAME, ios::in);
    
    if (!file) {
        cout << "\n\t\tNo Data is Present...\n";
        return;
    }

    int total = 0;
    string line;
    cin.ignore(numeric_limits<streamsize>::max(), '\n'); // Clean standard garbage out

    while (getline(file, line)) {
        if(line.empty()) continue;
        
        if (parseLine(line, name, roll_no, course, email_id, contact_no, mark, address)) {
            cout << "\n\tStudent No.: " << ++total;
            cout << "\n\tName: " << name;
            cout << "\n\tRoll No.: " << roll_no;
            cout << "\n\tCourse: " << course;
            cout << "\n\tEmail_id: " << email_id;
            cout << "\n\tContact_no: " << contact_no;
            cout << "\n\tMark: " << mark;
            cout << "\n\tAddress: " << address << "\n";
            cout << "\t---------------------------------------";

            if (total % 5 == 0) {
                cout << "\n\tPress Enter to display more records...";
                cin.get();
            }
        }
    }

    if (total == 0) {
        cout << "\n\t\tNo Data Found...\n";
    }
    file.close();
}

// Modify Student Record
void Student::modify() {
    fstream file, file1;
    string target_roll;
    int found = 0;

    cout << "\n-------------------------------------------------------------------------------------------------------" << endl;
    cout << "------------------------------------- Student Modify Details ------------------------------------------" << endl;
    
    file.open(FILENAME, ios::in);
    if (!file) {
        cout << "\n\t\t\tNo Data is Present..";
        return;
    }
    
    cout << "\nEnter Roll_no of Student which you want to Modify: ";
    cin >> target_roll;
    
    file1.open(TEMP_FILENAME, ios::out);
    
    string line;
    while (getline(file, line)) {
        if(line.empty()) continue;

        string t_name, t_roll, t_course, t_email, t_address;
        long long t_contact;
        float t_mark;

        if (parseLine(line, t_name, t_roll, t_course, t_email, t_contact, t_mark, t_address)) {
            if (t_roll != target_roll) {
                file1 << line << "\n";
            } else {
                found++;
                cout << "\n\t\t\tCurrent Details:\n";
                cout << "\t\t\tName: " << t_name << "\n";
                cout << "\t\t\tRoll No.: " << t_roll << "\n";
                cout << "\t\t\tCourse: " << t_course << "\n";
                cout << "\t\t\tEmail Id: " << t_email << "\n";
                cout << "\t\t\tContact No.: " << t_contact << "\n";
                cout << "\t\t\tMark: " << t_mark << "\n";
                cout << "\t\t\tAddress: " << t_address << "\n";

                // Get new details
                cout << "\n\t\t\tEnter New Details:\n";
                cout << "\t\t\tEnter Name: ";
                cin.ignore();
                getline(cin, name);
                
                do {
                    cout << "\t\t\tEnter Roll No.: ";
                    getline(cin, roll_no);
                    if (!isValidRollNo(roll_no)) {
                        cout << "\t\t\tInvalid Roll Number! Try Again.\n";
                    }
                } while (!isValidRollNo(roll_no));

                cout << "\t\t\tEnter Course: ";
                getline(cin, course);

                do {
                    cout << "\t\t\tEnter Email Id (name@gmail.com): ";
                    getline(cin, email_id);
                    if (!isValidEmail(email_id)) {
                        cout << "\t\t\tInvalid Email! Try Again.\n";
                    }
                } while (!isValidEmail(email_id));

                getValidContactNo();

                cout << "\t\t\tEnter mark: ";
                cin >> mark;
                cin.ignore(numeric_limits<streamsize>::max(), '\n');
                cout << "\t\t\tEnter Address: ";
                getline(cin, address);

                file1 << name << DELIMITER << roll_no << DELIMITER << course << DELIMITER 
                      << email_id << DELIMITER << contact_no << DELIMITER << mark << DELIMITER << address << "\n";
                cout << "\n\t\t\tRecord Updated Successfully!\n";
            }
        }
    }

    file1.close();
    file.close();

    if (found == 0) {
        cout << "\n\n\t\t\t Student Roll No. Not Found....";
        remove(TEMP_FILENAME.c_str());
    } else {
        remove(FILENAME.c_str());
        rename(TEMP_FILENAME.c_str(), FILENAME.c_str());
    }
}

// Search Student Record
void Student::search() {
    fstream file;
    int found = 0;

    file.open(FILENAME, ios::in);
    if (!file) {
        cout << "\n\t\t\tNo Data is Present... " << endl;
        return;
    }

    string target_roll;
    cout << "\n-------------------------------------------------------------------------------------------------------" << endl;
    cout << "------------------------------------- Student Search Table --------------------------------------------" << endl;
    cout << "\nEnter Roll No. of Student which you want to search: ";
    cin >> target_roll;
    cin.ignore(numeric_limits<streamsize>::max(), '\n');

    string line;
    while (getline(file, line)) {
        if(line.empty()) continue;

        if (parseLine(line, name, roll_no, course, email_id, contact_no, mark, address)) {
            if (roll_no == target_roll) {
                cout << "\n\n\t\t\tName: " << name << "\n";
                cout << "\t\t\tRoll No.: " << roll_no << "\n";
                cout << "\t\t\tCourse: " << course << "\n";
                cout << "\t\t\tEmail Id: " << email_id << "\n";
                cout << "\t\t\tContact No.: " << contact_no << "\n";
                cout << "\t\t\tMark: " << mark << "\n";
                cout << "\t\t\tAddress: " << address << "\n";
                found++;
                break;
            }
        }
    }
    
    if (found == 0) {
        cout << "\n\t\t\t Student Roll No. Not Found....";
    }

    file.close();
}

// Delete Student Record
void Student::deleteStudent() {
    fstream file, file1;
    string target_roll;
    int found = 0;

    cout << "\n-------------------------------------------------------------------------------------------------------" << endl;
    cout << "------------------------------------- Delete Student Details ------------------------------------------" << endl;
    file.open(FILENAME, ios::in);
    if (!file) {
        cout << "\n\t\t\tNo Data is Present..";
        return;
    }

    cout << "\nEnter Roll No. of Student which you want to Delete Data: ";
    cin >> target_roll;
    
    char confirm;
    cout << "\n\t\tAre you sure you want to delete this record? (Y/N): ";
    cin >> confirm;
    if (confirm != 'Y' && confirm != 'y') {
        cout << "\n\t\tDeletion cancelled.\n";
        file.close();
        return;
    }

    file1.open(TEMP_FILENAME, ios::out);

    string line;
    while (getline(file, line)) {
        if(line.empty()) continue;

        string t_name, t_roll, t_course, t_email, t_address;
        long long t_contact;
        float t_mark;

        if (parseLine(line, t_name, t_roll, t_course, t_email, t_contact, t_mark, t_address)) {
            if (t_roll != target_roll) {
                file1 << line << "\n";
            } else {
                found++;
            }
        }
    }

    file1.close();
    file.close();

    if (found == 0) {
        cout << "\n\t\t\t Student Roll No. Not Found....";
        remove(TEMP_FILENAME.c_str());
    } else {
        cout << "\n\t\t\tSuccessfully Deleted Data\n";
        remove(FILENAME.c_str());
        rename(TEMP_FILENAME.c_str(), FILENAME.c_str());
    }
}

// Main Function
int main() {
    Student project;
    project.menu();
    return 0;
}