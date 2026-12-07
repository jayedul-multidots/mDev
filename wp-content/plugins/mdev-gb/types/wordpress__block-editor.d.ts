/**
 * Types for the parts of `@wordpress/block-editor` that the blocks use.
 *
 * The package (18.x) ships no entry point declarations (its `build-types`
 * folder covers only a few internal modules), and `@types/wordpress__block-editor`
 * is now an empty stub that defers to it. Delete this file once the package
 * publishes an `index.d.ts`; until then, declare any further export here when
 * a block starts using it.
 */
declare module '@wordpress/block-editor' {
	import type {
		ComponentType,
		HTMLAttributes,
		ReactNode,
		RefCallback,
	} from 'react';
	import type { ReduxStoreConfig, StoreDescriptor } from '@wordpress/data';

	/** One template entry: block name, attributes and inner blocks. */
	export type TemplateItem = [
		name: string,
		attributes?: Record< string, unknown >,
		innerBlocks?: TemplateItem[],
	];

	export interface InnerBlocksOptions {
		template?: TemplateItem[];
		templateLock?: 'all' | 'insert' | 'contentOnly' | false;
		allowedBlocks?: string[];
	}

	/** The given props merged with the block wrapper's own. */
	export type BlockProps< P > = P &
		HTMLAttributes< HTMLElement > & { ref: RefCallback< HTMLElement > };

	export function useBlockProps<
		P extends HTMLAttributes< HTMLElement > = HTMLAttributes< HTMLElement >,
	>( props?: P ): BlockProps< P >;

	export function useInnerBlocksProps<
		P extends HTMLAttributes< HTMLElement > = HTMLAttributes< HTMLElement >,
	>(
		props?: P,
		options?: InnerBlocksOptions
	): BlockProps< P > & { children: ReactNode };

	export const InnerBlocks: ComponentType< InnerBlocksOptions > & {
		Content: ComponentType;
	};

	export const InspectorControls: ComponentType< {
		children?: ReactNode;
		group?: string;
	} >;

	export interface RichTextProps {
		tagName?: string;
		value: string;
		onChange: ( value: string ) => void;
		className?: string;
		placeholder?: string;
		allowedFormats?: string[];
		withoutInteractiveFormatting?: boolean;
		'aria-label'?: string;
	}

	export const RichText: ComponentType< RichTextProps >;

	/** An image size offered by the editor (from `image_size_names_choose`). */
	export interface EditorImageSize {
		slug: string;
		name: string;
	}

	export interface BlockEditorSettings {
		imageSizes?: EditorImageSize[];
		[ key: string ]: unknown;
	}

	export const store: StoreDescriptor<
		ReduxStoreConfig<
			unknown,
			Record< string, never >,
			{ getSettings: ( state: unknown ) => BlockEditorSettings }
		>
	>;
}
