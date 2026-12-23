/**
 * ESLint flat config: the WordPress JavaScript coding standards, with Prettier
 * formatting from the WordPress Prettier config, for Node.js. With TypeScript
 * installed, the preset lints *.ts with typescript-eslint and drops JSDoc
 * type tags there (the signatures carry the types).
 */
import wordpress from '@wordpress/eslint-plugin';
import globals from 'globals';

export default [
	// Build output (npm run build).
	{ ignores: [ 'dist/' ] },
	...wordpress.configs.recommended,
	{
		languageOptions: {
			ecmaVersion: 2024,
			sourceType: 'module',
			globals: {
				...globals.node,
			},
		},
	},
];
