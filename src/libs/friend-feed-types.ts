export interface CircleSource {id:string;home:string;name:string;avatar:string;feed:string;status?:string;checkedAt?:string|null}
export interface CirclePost {url:string;title:string;publishedAt:string;sourceId:string}
export interface CircleSnapshot {schemaVersion:number;checkedAt:string|null;sources:CircleSource[];posts:CirclePost[]}
