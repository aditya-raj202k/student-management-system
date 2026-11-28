#include <stdio.h>
int main()
{
    int n, i;
    printf("enter  your number :");
    scanf("%d", &n);
    for (int i = 2; i <= n; i++)
    {
        if (n % i == 0)
        {
            break;
        }
    }
    if (i == n)
    {
        printf("enter number is prime");
    }
    else
    {
        printf("enter number is not prime");
    }

    return 0;
}