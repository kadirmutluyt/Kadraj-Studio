import type {ComponentProps} from 'react';

/** Transport belongs to the editor, regardless of GPU availability or clip mode. */
export function PreviewVideo(props:Omit<ComponentProps<'video'>,'controls'>){
 return <video {...props} controls={false} playsInline/>;
}
