# 心屿 (MindIsland) API 服务

情绪陪伴 AI 对话后端服务

## 快速启动

### Windows
双击运行 `start.bat`

### Mac/Linux
```bash
chmod +x start.sh
./start.sh
```

## 手动启动

```bash
# 1. 创建虚拟环境
python -m venv venv

# 2. 激活虚拟环境
# Windows:
venv\Scripts\activate
# Mac/Linux:
source venv/bin/activate

# 3. 安装依赖
pip install -r requirements.txt

# 4. 启动服务
python app.py
```

## 配置 AI 服务

复制 `.env.example` 为 `.env` 并配置：

```bash
# 使用模拟回复（无需 API Key，用于测试）
AI_PROVIDER=mock

# 使用智谱 GLM（推荐，国产好用）
AI_PROVIDER=zhipu
ZHIPU_API_KEY=你的API密钥
ZHIPU_MODEL=glm-4-flash

# 使用 OpenAI
AI_PROVIDER=openai
OPENAI_API_KEY=sk-xxx
OPENAI_MODEL=gpt-4o-mini

# 使用 DeepSeek（性价比高）
AI_PROVIDER=deepseek
DEEPSEEK_API_KEY=sk-xxx
DEEPSEEK_MODEL=deepseek-chat
```

## API 接口

### POST /api/chat
发送聊天消息

**请求:**
```json
{
  "message": "今天好累啊",
  "history": [
    {"role": "user", "content": "之前的消息"},
    {"role": "assistant", "content": "之前的回复"}
  ]
}
```

**响应:**
```json
{
  "reply": "我听到你说的了。备考辛苦了，想多和我聊聊吗？",
  "timestamp": "2026-04-02T12:00:00"
}
```

### GET /api/health
健康检查

## 测试

```bash
curl -X POST http://192.168.8.1:8000/api/chat \
  -H "Content-Type: application/json" \
  -d '{"message": "你好", "history": []}'
```
