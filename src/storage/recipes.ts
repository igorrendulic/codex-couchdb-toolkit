export interface Recipe {
  id: string;
  label: string;
  description: string;
  databases: string[];
  codeAnchors: string[];
  steps: string[];
  createdAt: string;
  updatedAt: string;
}

export type RecipeInput = Omit<Recipe, "id" | "createdAt" | "updatedAt"> & {
  id?: string;
};

function tokenize(value: string): Set<string> {
  return new Set(
    value
      .toLowerCase()
      .split(/[^a-z0-9_@./-]+/u)
      .filter((token) => token.length > 2)
  );
}

function recipeText(recipe: Recipe): string {
  return [
    recipe.label,
    recipe.description,
    ...recipe.databases,
    ...recipe.codeAnchors,
    ...recipe.steps
  ].join(" ");
}

function slugify(value: string): string {
  return value
    .toLowerCase()
    .replace(/[^a-z0-9]+/g, "-")
    .replace(/^-+|-+$/g, "")
    .slice(0, 80);
}

export class RecipeStore {
  constructor(private readonly recipes: Recipe[] = []) {}

  list(): Recipe[] {
    return [...this.recipes].sort((a, b) => b.updatedAt.localeCompare(a.updatedAt));
  }

  save(input: RecipeInput, now = new Date()): Recipe {
    const timestamp = now.toISOString();
    const id = input.id ?? slugify(input.label);
    const existing = this.recipes.findIndex((recipe) => recipe.id === id);
    const recipe: Recipe = {
      ...input,
      id,
      createdAt: existing >= 0 ? this.recipes[existing].createdAt : timestamp,
      updatedAt: timestamp
    };

    if (existing >= 0) {
      this.recipes[existing] = recipe;
    } else {
      this.recipes.push(recipe);
    }

    return recipe;
  }

  suggest(prompt: string, maxResults = 5): Recipe[] {
    const promptTokens = tokenize(prompt);
    if (promptTokens.size === 0) {
      return [];
    }

    return this.recipes
      .map((recipe) => {
        const tokens = tokenize(recipeText(recipe));
        const score = [...promptTokens].filter((token) => tokens.has(token)).length;
        return { recipe, score };
      })
      .filter(({ score }) => score > 0)
      .sort((a, b) => b.score - a.score || b.recipe.updatedAt.localeCompare(a.recipe.updatedAt))
      .slice(0, maxResults)
      .map(({ recipe }) => recipe);
  }
}

