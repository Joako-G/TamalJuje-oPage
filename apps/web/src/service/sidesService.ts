import { supabase } from "../lib/supabase";

export interface ISide {
    id: string;
    name: string;
    is_available: boolean;
}

export async function getAllSides(): Promise<ISide[]> {
    const { data, error } = await supabase
        .from('sides')
        .select('id, name, is_available')
        .eq('is_available', true)
        // La base rechaza las extra en los pedidos web.
        .eq('is_extra', false)
        .order('name', { ascending: true });

    if (error) throw error;
    return (data ?? []) as ISide[];
}
