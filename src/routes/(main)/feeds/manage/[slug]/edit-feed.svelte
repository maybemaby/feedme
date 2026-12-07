<script lang="ts">
	import { editFeed } from './actions.remote';
	import FormGroup from '#lib/components/form-group.svelte';
	import { Input } from '#lib/components/ui/input/index.js';
	import { Label } from '#lib/components/ui/label/index.js';
	import FolderSelect from '#lib/components/folder-select.svelte';
	import { Button } from '#lib/components/ui/button/index.js';

	const { url, folderId } = editFeed.fields;

	let {
		feedSlug,
		initialData
	}: { feedSlug: string; initialData: { url: string; folderId: number | null } } = $props();

	let defaultFieldId = $derived(editFeed.result?.feed.folderId ?? initialData.folderId);

	$effect.pre(() => {
		url.set(initialData.url);
		if (defaultFieldId) {
			folderId.set(defaultFieldId?.toString() ?? '');
		} else {
			folderId.set('');
		}
	});
</script>

<form {...editFeed} class="flex flex-col gap-2">
	<input {...editFeed.fields.slug.as('hidden', feedSlug)} />
	<FormGroup errors={url.issues()} field="url">
		<Label for="url">Feed URL</Label>
		<Input {...url.as('url')} />
	</FormGroup>
	<FormGroup field="folderId" errors={folderId.issues()}>
		<Label for="folderId">Folder</Label>
		<FolderSelect {...folderId.as('select')} />
	</FormGroup>
	<Button type="submit" class="mt-4 rounded-none active:scale-95" size="lg">Save</Button>
	{#if editFeed.result?.success && !editFeed.pending}
		<p class="text-success">Feed updated successfully!</p>
	{/if}
</form>
