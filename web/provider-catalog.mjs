export const providers=[
  {id:'chatgpt',name:'ChatGPT',web:'https://chatgpt.com/',api:'https://api.openai.com/v1',docs:'https://developers.openai.com/api/docs',color:'#1c8b74',note:'API 与 ChatGPT 网页账号授权分别配置。'},
  {id:'qwen',name:'Qwen 千问',web:'https://chat.qwen.ai/',api:'https://dashscope.aliyuncs.com/compatible-mode/v1',docs:'https://help.aliyun.com/en/model-studio/compatibility-of-openai-with-dashscope',color:'#7563c7',note:'默认北京兼容地址；可改为控制台给出的工作区和地区地址。'},
  {id:'deepseek',name:'DeepSeek',web:'https://chat.deepseek.com/',api:'https://api.deepseek.com/v1',docs:'https://api-docs.deepseek.com/',color:'#4576de',note:'请选择账号可用模型。图片输入需要所选模型支持视觉。'},
  {id:'kimi',name:'Kimi',web:'https://www.kimi.com/',api:'https://api.moonshot.cn/v1',docs:'https://platform.moonshot.cn/docs',color:'#385853',note:'Moonshot 中国区 API；国际区请修改为服务商提供的地址。'},
  {id:'glm',name:'GLM 智谱',web:'https://chatglm.cn/',api:'https://open.bigmodel.cn/api/paas/v4',docs:'https://docs.bigmodel.cn/cn/guide/develop/openai/introduction',color:'#4b63b5',note:'智谱标准 API 地址；Coding Plan 使用独立地址与额度，请按套餐文档配置。'},
  {id:'gemini',name:'Gemini',web:'https://gemini.google.com/app',api:'https://generativelanguage.googleapis.com/v1beta/openai',docs:'https://ai.google.dev/gemini-api/docs/openai',color:'#4480c8',note:'使用 Google AI Studio 的 Gemini API Key，非网页 Cookie。'}
];
export const providerById=id=>providers.find(p=>p.id===id);
