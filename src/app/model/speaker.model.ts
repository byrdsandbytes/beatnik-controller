export interface Speaker {
    id: string;
    image: string;
    manufacturer: string;
    model: string;
    year: number;
    type: string;
    /** Not offered in the speaker picker (e.g. image not good enough); devices already using it still show it. */
    hidden?: boolean;
}