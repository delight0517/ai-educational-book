import { ConvertChineseVariant } from '@/types/book';

const initSimpleCC = async () => {};

const runSimpleCC = (text: string, _variant: ConvertChineseVariant, _reverse = false): string => {
  return text;
};

export { initSimpleCC, runSimpleCC };
