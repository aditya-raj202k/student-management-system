# include<iostream>
# include<vector>
# include <string>
using namespace std;

   class student {
   
    public:

    int roll;
    
   string name;
    float marks;
    //add new student
    void addstudent() {
        cout<<"\n Enter roll number";
        cin>>roll;
    
        cout <<"Enter name";
        cin>> name;
       
        cout<<"Enter marks";
        cin>>marks;
      
        
    }
       //search student
     void searchstudent(){
     int r;
     cout<<"\nEnter roll number to search";
     
     cin>>r;
      cout<<"\n roll number";
      cin>>r;
     if (r == roll){
     cout<<"\nstudent found!\n";
     cout<<"roll number"<<roll<<endl;
     cout <<"name"<<name<<endl;
     cout<<"marks"<<marks<<endl;
     }
     else{
      cout<<"\nstudent not found!\n" ;
     }
    }
      // marks update
    void updatemarks(){
     int r;
     cout<<"\nEnter roll number";
      cin>>r;
      if(r==roll){
        cout<<"Enter new marks";
        cin>>marks;
        cout<<"marks updated successfully!\n";
      }
      else{
        cout<<"\nstudent not found!\n";
      }
    }
        // Disp[lay student
        void displaystudent() const{
        cout<<"\n----students Details-----\n" ;
        cout<<"\nroll number  "<<roll<<endl;
        cout<<"\nmarks"<<marks<<endl;
        }
    };
    
           int main(){
           vector<student>students;
            int choice;

            do{
            cout<<"\n=====Student management system=====\n  " ;
            cout<<"1. add student\n";
            cout<<"2. search student\n";
            cout<<"3. update student marks\n";
            cout<<"4. Display all student details\n";
            cout<<"5. exit\n";
            cout<<"Enter your choice";
              cin>>choice;
           switch(choice) {
            case 1 :{
              student s;
            s.addstudent();
            students.push_back(s);
            cout<<"student addedd succesfully!\n";
            break;
            }
            case 2 :{
            int roll;
            bool found=false;
            cout<<"Enter roll number to search";
             cin>>roll;
             for(const auto &s : students) {
              if(s.roll==roll){
             s.displaystudent();
             found=true;
             break;
              }
            }
            if(!found)
            cout<<"student not found!\n";
            break; }

            case 3 : {
            int roll;
            bool found=false;
            cout<<"Enter roll number";
            cin>>roll;
            for(auto&s: students){
              if(s.roll==roll){
                cout<<"marks updated successfully!\n";
                found=true;
                break;
              }
            }
            if(!found)
            cout<<"student not found!\n";
            break;}
            case 4 :{
              if(students.empty()) {
              cout<<"no student available!\n" ;
              }else{
              cout<<"\n===student list===\n" ; 
              for(const auto &s: students){
            s.displaystudent();
            cout<<"___________\n";
              }
            }
            break;}
            case 5 :
            cout<<"exiting program...\n";
            break;
            default:
            cout<<"\ninvalid choice!\n";
           }
        }while (choice !=5);
         
        return 0; 
    
    }

      


