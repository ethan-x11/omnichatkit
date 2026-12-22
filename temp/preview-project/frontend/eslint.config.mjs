import next from "@next/eslint-plugin-next";
import ts from "typescript-eslint";

export default [
  ...ts.configs.recommended,
  next.configs["core-web-vitals"],
];
