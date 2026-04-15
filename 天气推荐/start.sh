#!/bin/bash

# 天气推荐小程序 - 服务端启动脚本

echo "================================"
echo "  天气推荐小程序 - 服务端启动"
echo "================================"
echo ""

# 进入服务端目录
cd "$(dirname "$0")/server"

# 检查依赖是否安装
if [ ! -d "node_modules" ]; then
    echo "📦 首次运行，正在安装依赖..."
    npm install
    echo ""
fi

# 检查 .env 文件
if [ ! -f ".env" ]; then
    echo "⚠️  警告：未找到 .env 文件"
    echo "📝 正在从 .env.example 创建 .env..."
    cp .env.example .env
    echo "✅ 已创建 .env 文件，请根据需要修改配置"
    echo ""
fi

# 检查端口是否被占用
PORT=8787
if lsof -i :$PORT > /dev/null 2>&1; then
    echo "⚠️  端口 $PORT 已被占用"
    echo "🔍 正在查找占用进程..."
    lsof -i :$PORT
    echo ""
    read -p "是否要停止现有进程？(y/n) " -n 1 -r
    echo ""
    if [[ $REPLY =~ ^[Yy]$ ]]; then
        echo "🛑 正在停止现有进程..."
        lsof -ti :$PORT | xargs kill -9
        echo "✅ 已停止"
        sleep 1
    else
        echo "❌ 取消启动"
        exit 1
    fi
fi

# 启动服务
echo "🚀 正在启动服务..."
echo "📍 服务地址: http://localhost:$PORT"
echo "📝 按 Ctrl+C 停止服务"
echo ""
echo "================================"
echo ""

npm start
