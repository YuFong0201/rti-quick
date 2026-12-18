import { CountyTemplate, TemplateId } from '../../types/schema';
import generalTemplate from './general.json';
import changhuaTemplate from './changhua.json';
import tainanTemplate from './tainan.json';

export const COUNTY_TEMPLATES: CountyTemplate[] = [
  generalTemplate as CountyTemplate,
  changhuaTemplate as CountyTemplate,
  tainanTemplate as CountyTemplate,
];

export function getTemplateById(id: TemplateId): CountyTemplate {
  return (
    COUNTY_TEMPLATES.find((t) => t.id === id) ??
    (generalTemplate as CountyTemplate)
  );
}
