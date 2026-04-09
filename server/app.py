# -*- coding: utf-8 -*-
"""
心屿 (MindIsland) - 后端服务
情绪陪伴 AI 对话接口
"""

from flask import Flask, request, jsonify
from flask_cors import CORS
import os
from datetime import datetime
from dotenv import load_dotenv

# 加载 .env 文件
load_dotenv()

app = Flask(__name__)
CORS(app)  # 允许跨域请求

# ==================== 配置区域 ====================

# AI 服务配置
# 选项: "mock" (模拟回复) | "openai" (OpenAI) | "deepseek" (DeepSeek) | "custom" (自定义)
AI_PROVIDER = os.getenv("AI_PROVIDER", "mock")

# OpenAI 配置
OPENAI_API_KEY = os.getenv("OPENAI_API_KEY", "")
OPENAI_MODEL = os.getenv("OPENAI_MODEL", "gpt-4o-mini")

# DeepSeek 配置
DEEPSEEK_API_KEY = os.getenv("DEEPSEEK_API_KEY", "")
DEEPSEEK_MODEL = os.getenv("DEEPSEEK_MODEL", "deepseek-chat")

# 智谱 GLM 配置
ZHIPU_API_KEY = os.getenv("ZHIPU_API_KEY", "")
ZHIPU_MODEL = os.getenv("ZHIPU_MODEL", "glm-4-flash")

# ==================== AI 服务实现 ====================

def mock_ai_response(message, history):
    """模拟 AI 回复（用于测试）"""
    # 情绪陪伴的预设回复
    responses = [
        f"我听到你说的了：「{message}」\n\n备考路上有压力是很正常的，想多和我聊聊吗？",
        f"嗯嗯，我在认真听你说。「{message}」\n\n这种感觉我理解，你已经很努力了。",
        f"谢谢你愿意分享。「{message}」\n\n记住，休息也是备考的一部分哦~",
        f"我感受到你的情绪了。「{message}」\n\n要不要试试深呼吸？哪怕只有一分钟也能放松一下。",
        f"听起来你现在状态是「{message}」\n\n慢慢来，一步一步来，你会找到属于自己的节奏的。",
    ]
    import random
    return random.choice(responses)


def openai_ai_response(message, history):
    """使用 OpenAI API"""
    try:
        import openai
        client = openai.OpenAI(api_key=OPENAI_API_KEY)

        # 构建消息历史
        messages = [
            {
                "role": "system",
                "content": "你是「心屿」的情绪陪伴助手。你的用户是正在备考的学生，可能感到压力、焦虑或疲惫。你的语气要温暖、温柔、有同理心。回复要简洁（50-100字），多给予理解和鼓励。避免说教，多倾听和支持。"
            }
        ]

        # 添加历史对话（最近5轮）
        for msg in history[-10:]:
            messages.append({"role": msg["role"], "content": msg["content"]})

        # 添加当前消息
        messages.append({"role": "user", "content": message})

        response = client.chat.completions.create(
            model=OPENAI_MODEL,
            messages=messages,
            max_tokens=300,
            temperature=0.8,
        )

        return response.choices[0].message.content

    except Exception as e:
        print(f"OpenAI API 错误: {e}")
        return f"抱歉，AI 服务暂时不可用：{str(e)}"


def deepseek_ai_response(message, history):
    """使用 DeepSeek API"""
    try:
        import openai
        # DeepSeek 兼容 OpenAI API
        client = openai.OpenAI(
            api_key=DEEPSEEK_API_KEY,
            base_url="https://api.deepseek.com"
        )

        messages = [
            {
                "role": "system",
                "content": "你是「心屿」的情绪陪伴助手。你的用户是正在备考的学生，可能感到压力、焦虑或疲惫。你的语气要温暖、温柔、有同理心。回复要简洁（50-100字），多给予理解和鼓励。"
            }
        ]

        for msg in history[-10:]:
            messages.append({"role": msg["role"], "content": msg["content"]})

        messages.append({"role": "user", "content": message})

        response = client.chat.completions.create(
            model=DEEPSEEK_MODEL,
            messages=messages,
            max_tokens=300,
            temperature=0.8,
        )

        return response.choices[0].message.content

    except Exception as e:
        print(f"DeepSeek API 错误: {e}")
        return f"抱歉，AI 服务暂时不可用：{str(e)}"


def zhipu_ai_response(message, history):
    """使用智谱 GLM API"""
    try:
        import openai
        # 智谱 GLM 兼容 OpenAI API
        client = openai.OpenAI(
            api_key=ZHIPU_API_KEY,
            base_url="https://open.bigmodel.cn/api/paas/v4/"
        )

        messages = [
            {
                "role": "system",
                "content": "你是「心屿」的情绪陪伴助手。你的用户是正在备考的学生，可能感到压力、焦虑或疲惫。你的语气要温暖、温柔、有同理心。回复要简洁（50-100字），多给予理解和鼓励。避免说教，多倾听和支持。"
            }
        ]

        for msg in history[-10:]:
            messages.append({"role": msg["role"], "content": msg["content"]})

        messages.append({"role": "user", "content": message})

        response = client.chat.completions.create(
            model=ZHIPU_MODEL,
            messages=messages,
            max_tokens=300,
            temperature=0.8,
        )

        return response.choices[0].message.content

    except Exception as e:
        print(f"智谱 GLM API 错误: {e}")
        return f"抱歉，AI 服务暂时不可用：{str(e)}"


# AI 路由
AI_FUNCTIONS = {
    "mock": mock_ai_response,
    "openai": openai_ai_response,
    "deepseek": deepseek_ai_response,
    "zhipu": zhipu_ai_response,
}

# ==================== API 接口 ====================

@app.route('/api/chat', methods=['POST'])
def chat():
    """AI 对话接口"""
    try:
        data = request.json
        message = data.get('message', '').strip()
        history = data.get('history', [])

        if not message:
            return jsonify({'error': '消息不能为空'}), 400

        # 选择 AI 服务
        ai_func = AI_FUNCTIONS.get(AI_PROVIDER, mock_ai_response)
        reply = ai_func(message, history)

        return jsonify({
            'reply': reply,
            'timestamp': datetime.now().isoformat()
        })

    except Exception as e:
        print(f"聊天接口错误: {e}")
        return jsonify({'error': str(e)}), 500


@app.route('/api/health', methods=['GET'])
def health():
    """健康检查接口"""
    return jsonify({
        'status': 'ok',
        'service': 'MindIsland API',
        'ai_provider': AI_PROVIDER,
        'timestamp': datetime.now().isoformat()
    })


@app.route('/', methods=['GET'])
def index():
    """首页"""
    return jsonify({
        'service': '心屿 (MindIsland) API',
        'version': '1.0.0',
        'endpoints': {
            'chat': 'POST /api/chat',
            'health': 'GET /api/health'
        }
    })


# ==================== 启动服务 ====================

if __name__ == '__main__':
    import sys
    import io

    # 设置stdout为UTF-8编码，避免Windows终端GBK编码问题
    if sys.platform == 'win32':
        sys.stdout = io.TextIOWrapper(sys.stdout.buffer, encoding='utf-8')

    print("=" * 50)
    print("心屿 (MindIsland) API 服务启动中...")
    print(f"地址: http://0.0.0.0:8000")
    print(f"本地: http://192.168.8.1:8000")
    print(f"AI 服务: {AI_PROVIDER}")
    print("=" * 50)

    if AI_PROVIDER == "openai" and not OPENAI_API_KEY:
        print("警告: 使用 OpenAI 但未设置 OPENAI_API_KEY，将使用模拟回复")
        AI_PROVIDER = "mock"
    elif AI_PROVIDER == "deepseek" and not DEEPSEEK_API_KEY:
        print("警告: 使用 DeepSeek 但未设置 DEEPSEEK_API_KEY，将使用模拟回复")
        AI_PROVIDER = "mock"
    elif AI_PROVIDER == "zhipu" and not ZHIPU_API_KEY:
        print("警告: 使用智谱 GLM 但未设置 ZHIPU_API_KEY，将使用模拟回复")
        AI_PROVIDER = "mock"

    app.run(host='0.0.0.0', port=8000, debug=True)
