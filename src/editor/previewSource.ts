/** Preview URLs are runtime resources, never replacements for persisted source paths.
 * A trim changes the source time range, not the decoding source. The legacy proxy
 * covers the complete video with the same time axis and can be reused by clips.
 */
export function previewPath(sourcePath:string,media?:{path:string;preview:string}):string {
 const canonical=(path:string)=>path.replaceAll('\\','/').toLowerCase();
 return media?.preview&&canonical(media.path)===canonical(sourcePath)?media.preview:sourcePath;
}
