/**
 * 打招呼函数
 * @param name - 要打招呼的名字，默认为 "World"
 * @returns 返回问候语字符串
 */
export function sayHello(name: string = "World"): string {
  return `Hello, ${name}!`;
}

// 如果直接运行此文件，则输出示例
if (require.main === module) {
  console.log(sayHello());
  console.log(sayHello("TypeScript"));
}