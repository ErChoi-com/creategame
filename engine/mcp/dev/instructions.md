Callback development tools. Use these before grepping or reading whole files; each reply is small and capped.
  Start here:             repo_map (the areas, what each is for, and how to check on it); repo_map {area:"director"} or {area:"balance"} for one
  Where is a file?        find_files (by name, camelCase words, path parts, loose letters)   list_dir for a folder's layout
  Where is X defined?     find_symbol (function, class, type, constant, test, heading)
  What is in this file?   outline, then read_lines for just the part you need (about 100 lines max per call)
  Who says "foo"?         search_text (contents; capped, with a total)
  Design rule -> code?    find_section "14.3" gives the heading and every line that cites it
  What does a change hit? imports (what it imports, who imports it), tests_for (tests and the command to run them)
  What changed lately?    git_log
A reply with truncated:true was cut: narrow the query (ext, dir, a longer name) instead of asking for more.
