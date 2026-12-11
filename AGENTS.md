# Committing from build agents

Vercel blocks any deployment whose commit author has no matching GitHub account. The deployment shows: "The deployment was blocked because Vercel couldn't find a Git account for the commit author." Commits authored as `instinct@local` are blocked this way.

Always author commits as the repository owner:

```
git config user.name "mohamed20741"
git config user.email "50933424+mohamed20741@users.noreply.github.com"
```

For a single command:

```
git -c user.name=mohamed20741 \
    -c user.email=50933424+mohamed20741@users.noreply.github.com commit -m "..."
```

Then push to `main`. Vercel builds the commit and promotes it to production as usual.
