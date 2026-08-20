// CSS Modules 类型声明(供纯 tsc 校验使用)
declare module '*.module.css' {
  const classes: { [key: string]: string }
  export default classes
}
