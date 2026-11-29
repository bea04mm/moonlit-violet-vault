/**
 * Lean Material UI theme configuration for the Moonlit Violet Vault.
 * Aligned with the Linear / Raycast Dark Craft palette and Warm Paper Craft Light palette.
 * Palette colours are aligned with the CSS custom properties defined in globals.css
 * so that MUI components and Tailwind utilities always match visually.
 *
 * @packageDocumentation
 */
"use client"

import { createTheme } from "@mui/material/styles"
import type {} from "@mui/x-date-pickers/themeAugmentation"

/**
 * Material UI theme configuration for Dark Craft mode.
 * A custom dark theme matching the vault's moonlit violet aesthetic.
 */
export const darkTheme = createTheme({
  palette: {
    mode: "dark",
    primary: {
      main: "#b470ff",
      dark: "#8230f0",
      light: "#dbbfff",
      contrastText: "#ffffff",
    },
    secondary: {
      main: "#34d399",
    },
    error: {
      main: "#ef4444",
    },
    background: {
      default: "#0b0a10",
      paper: "#13111a",
    },
    text: {
      primary: "#e8e4f0",
      secondary: "#9e96b0",
    },
    divider: "rgba(255, 255, 255, 0.1)",
  },
  typography: {
    fontFamily: "inherit",
  },
})

/**
 * Material UI theme configuration for Warm Paper Craft Light mode.
 */
export const lightTheme = createTheme({
  palette: {
    mode: "light",
    primary: {
      main: "#7e22ce",
      dark: "#581c87",
      light: "#9333ea",
      contrastText: "#ffffff",
    },
    secondary: {
      main: "#059669",
    },
    error: {
      main: "#dc2626",
    },
    background: {
      default: "#faf8fc",
      paper: "#ffffff",
    },
    text: {
      primary: "#2c2438",
      secondary: "#6c627d",
    },
    divider: "#e3dced",
  },
  typography: {
    fontFamily: "inherit",
  },
})
