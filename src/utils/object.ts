/**
 * 判断两个对象值是否相同
 * @param {any} obj1 - 第一个对象
 * @param {any} obj2 - 第二个对象
 * @returns {boolean} - 如果两个对象值相同则返回true，否则返回false
 */
export function isEqual(obj1: any, obj2: any) {
  if (obj1 === obj2) return true;

  if (obj1 === null || obj2 === null) return false;

  // 获取类型
  const type1 = typeof obj1;
  const type2 = typeof obj2;

  // 类型不同则不相等
  if (type1 !== type2) return false;

  // 处理基本类型
  if (type1 !== 'object') return obj1 === obj2;

  // 处理日期对象
  if (obj1 instanceof Date && obj2 instanceof Date) {
    return obj1.getTime() === obj2.getTime();
  }

  // 处理数组
  if (Array.isArray(obj1) && Array.isArray(obj2)) {
    if (obj1.length !== obj2.length) return false;

    for (let i = 0; i < obj1.length; i++) {
      if (!isEqual(obj1[i], obj2[i])) return false;
    }

    return true;
  }

  // 处理普通对象 暂时不考虑Function RegExp
  if (!Array.isArray(obj1) && !Array.isArray(obj2)) {
    const keys1 = Object.keys(obj1);
    const keys2 = Object.keys(obj2);

    if (keys1.length !== keys2.length) return false;

    for (const key of keys1) {
      if (!obj2.hasOwnProperty(key)) return false;
      if (!isEqual(obj1[key], obj2[key])) return false;
    }

    return true;
  }

  return false;
}