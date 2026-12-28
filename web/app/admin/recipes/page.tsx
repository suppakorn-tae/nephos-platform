"use client";
import { RecipesView } from "./recipes-view";
import { useRecipes } from "./use-recipes";
export default function RecipesPage() { return <RecipesView owner={useRecipes()} />; }
