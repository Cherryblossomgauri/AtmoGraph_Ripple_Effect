# GitHub workflow for the new architecture

The uploaded ZIP does not contain a `.git` directory, so it cannot preserve or inspect your existing branches/remotes. Apply these commands in your original local repository after extracting the updated project files into it, or initialize a new repository if this is a fresh clone.

## 1. Check the current repository

```powershell
git status
git branch --show-current
git remote -v
```

## 2. Create the architecture branch

If your working tree is clean and you are on the correct `main` branch:

```powershell
git switch main
git pull origin main
git switch -c refactor/atmograph-new-architecture
```

If you already created `chore/project-structure-cleanup`, do not create a second branch blindly. You can rename that branch with:

```powershell
git branch -m refactor/atmograph-new-architecture
```

If the branch already exists, switch to it instead:

```powershell
git switch refactor/atmograph-new-architecture
```

## 3. Review and commit

Copy the updated project files into your repository, then run:

```powershell
git status --short
git diff --check
git add .
git status
git commit -m "refactor: establish compact AtmoGraph architecture"
```

Review the staged files before committing. `.env`, virtual environments, Python caches, generated tensors, model checkpoints and training reports should not be committed. The illustrative CSV inputs under `data/synthetic/` are intentionally trackable.

## 4. Push and open a pull request

```powershell
git push -u origin refactor/atmograph-new-architecture
```

Open GitHub and create a pull request from `refactor/atmograph-new-architecture` into `main`. Merge only after local setup and tests pass.
