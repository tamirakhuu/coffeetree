// Brands added manually in the admin panel that should stay out of the public brand menu/sitemap.
export const hiddenMenuBrands = new Set(['magister', 'jacks', 'jackscoffee', 'borbone', 'caffeborbone', 'starbucks', 'kalita', 'sweetpage', 'megacoffee', 'seoulfactory', 'sweetcup']);
export const brandMenuKey = name => (name || '').normalize('NFKD').toLowerCase().replace(/[\s'’‘`ʼ̀-ͯ-]/g, '');
