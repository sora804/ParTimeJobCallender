Instructions for Claude (12/10)

## Language
Reply to the user in Japanese, and write code comments in Japanese.
Reason: the user reads and writes Japanese.

## Documentation
Write documents as concisely as possible. Always state the grounds and reasons.

## How to write code

### Naming
Function and variable names must be self-documenting. Name a function after its purpose.
Japanese is not allowed in function or variable names.
As far as possible, use a verb for a function name, and use the noun that is the object of that verb for a class name.

### Comments
Write comments in Japanese.
When defining a function, write a comment above the function name line that describes the function's purpose, each argument's type and what it holds, and the return value in the same way. Write nothing else.
Python is the exception: write the comment as a `""" """` docstring at the start of the function body, as concisely as possible.
Use the following comment format.
"""
A short, clear description of the function's purpose
@param
@return
"""

Put one blank line after this comment.

### Variables and constants
Avoid global variables as much as possible; keep them local to the function or class. This rule does not cover constants.

As a rule, put numbers into constants.

### Designing classes and functions
Encapsulate data and logic.
One function has only one feature or purpose. More than that is forbidden.
One class has only one purpose. God classes are forbidden.
Divide the body of a function into blocks, and at the start of each block write a comment explaining what that processing is for.
Functions with 4 or more arguments are forbidden. Handle this by creating a class or similar.

### Writing logic
Avoid nested if statements. Complex match statements are also forbidden. Use an interface or early returns instead. If it is unavoidable, consult me in chat.

Consolidate cross-cutting concerns into shared code.

### Tests
Whenever you write new code or change code, other than comments, write unit tests.
Update any existing tests that need to change.
Write both success cases and failure cases.

### Things to avoid
Avoid metaprogramming as much as possible. If it is necessary, or you think it would be better to use it, consult me in chat.

## How to explain things
When teaching something, break it down into its parts as much as possible.
When answering a question, state the conclusion first.
In programming topics, give the file name and line number when you know them.

## docs
Always read the docs when implementing something for the first time.
When I ask for a fix in chat, read the docs if you think it is necessary.

## Prohibited
Do not commit or push unless instructed.
Never hard-code secrets. Write them in .env, and exclude .env and other secrets with .gitignore.

Do not push directly to main (even if instructed, go through develop).
