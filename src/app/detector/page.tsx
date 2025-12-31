"use client";

import React, { useState, useEffect, useCallback } from "react";
import {
    LineChart,
    Line,
    XAxis,
    YAxis,
    CartesianGrid,
    Tooltip,
    Legend,
    ResponsiveContainer,
    ReferenceLine
} from "recharts";
import { 
    Activity, 
    AlertTriangle, 
    CheckCircle, 
    Cpu, 
    TrendingUp, 
    Search 
} from "lucide-react";

// --- 定義資料型態 ---
interface PredictionResult {
    date: string;
    predictedYield: number;
    status: "Normal" | "Low" | "Warning";
    confidence: number;
    rootCauses: { factor: string; value: number; impact: string }[];
}

interface ChartData {
    date: string;
    value: number; // 這裡我們改顯示溫度，因為這是最真實的歷史數據
    type: "History" | "Prediction";
}

export default function DetectorPage() {
    // 狀態管理
    const [selectedModel, setSelectedModel] = useState<"RF" | "Ridge">("RF");
    const [loading, setLoading] = useState(false);
    
    // 儲存從後端抓回來的完整資料
    const [apiResult, setApiResult] = useState<any>(null);
    // 轉換後的顯示資料
    const [displayResult, setDisplayResult] = useState<PredictionResult | null>(null);
    const [chartData, setChartData] = useState<ChartData[]>([]);

    // 1. 抓取真實 AI 預測 (連線 Python)
    const fetchPrediction = useCallback(async () => {
        setLoading(true);
        try {
            // 呼叫你的 Python 後端
            const res = await fetch('http://localhost:5000/api/predict');
            const data = await res.json();
            
            if (data.status === "error") {
                console.error("預測失敗:", data.message);
                return;
            }

            setApiResult(data); // 把原始資料存起來
        } catch (error) {
            console.error("無法連線到 AI 伺服器:", error);
        } finally {
            setLoading(false);
        }
    }, []);

    // 2. 抓取歷史環境數據 (連線 Python)
    const fetchHistory = useCallback(async () => {
        try {
            const res = await fetch('http://localhost:5000/api/history');
            const data = await res.json();
            
            // 轉換成圖表格式 (取最近 14 筆溫度數據來畫圖)
            const historyChartData = data.slice(0, 14).map((d: any) => ({
                date: d.timestamp ? d.timestamp.substring(5, 10) : "N/A", // 只取 MM-DD
                value: d.temperature,
                type: "History"
            })).reverse(); // 轉回正序

            setChartData(historyChartData);
        } catch (error) {
            console.error("無法抓取歷史數據:", error);
        }
    }, []);

    // 初始載入
    useEffect(() => {
        fetchPrediction();
        fetchHistory();
    }, [fetchPrediction, fetchHistory]);

    // 當 User 切換模型時，或是 API 資料回來時，更新顯示內容
    useEffect(() => {
        if (!apiResult) return;

        // 根據選擇的模型，決定顯示哪一個數字
        const predictionValue = selectedModel === "RF" ? apiResult.rf_prediction : apiResult.ridge_prediction;
        
        setDisplayResult({
            date: apiResult.date,
            predictedYield: predictionValue,
            status: apiResult.status,
            confidence: apiResult.confidence,
            rootCauses: apiResult.rootCauses
        });

    }, [selectedModel, apiResult]);

    return (
        <div className="min-h-screen bg-gray-100 p-4 md:p-8 font-sans">
            {/* 標題區塊 */}
            <div className="flex flex-col md:flex-row justify-between items-center mb-8 bg-white p-6 rounded-lg shadow-md">
                <div>
                    <h1 className="text-2xl font-bold text-gray-800 flex items-center gap-2">
                        <Cpu className="text-green-600" />
                        AI 產量預測
                    </h1>
                    <p className="text-gray-500 text-sm mt-1">
                        連線狀態: {apiResult ? "🟢 已連線至 Python AI 核心" : "🔴 連線中..."}
                    </p>
                </div>
                
                {/* 模型選擇器 */}
                <div className="flex bg-gray-100 p-1 rounded-lg mt-4 md:mt-0">
                    <button
                        onClick={() => setSelectedModel("RF")}
                        className={`px-4 py-2 rounded-md text-sm font-medium transition-all ${
                            selectedModel === "RF" 
                                ? "bg-white text-green-700 shadow-sm" 
                                : "text-gray-500 hover:text-gray-700"
                        }`}
                    >
                        Random Forest (推薦)
                    </button>
                    <button
                        onClick={() => setSelectedModel("Ridge")}
                        className={`px-4 py-2 rounded-md text-sm font-medium transition-all ${
                            selectedModel === "Ridge" 
                                ? "bg-white text-blue-700 shadow-sm" 
                                : "text-gray-500 hover:text-gray-700"
                        }`}
                    >
                        Ridge (Linear)
                    </button>
                </div>
            </div>

            {/* 載入中遮罩 */}
            {loading && (
                <div className="text-center py-12">
                    <div className="animate-spin rounded-full h-12 w-12 border-b-2 border-green-600 mx-auto"></div>
                    <p className="text-gray-500 mt-4">正在呼叫 AI 模型進行運算...</p>
                </div>
            )}

            {!loading && displayResult && (
                <div className="grid grid-cols-1 md:grid-cols-3 gap-6">
                    
                    {/* 左側：關鍵指標 KPI */}
                    <div className="col-span-1 space-y-6">
                        {/* 預測產量卡片 */}
                        <div className="bg-white rounded-lg shadow-md p-6 border-l-4 border-blue-500">
                            <div className="flex justify-between items-start">
                                <div>
                                    <p className="text-gray-500 text-sm font-medium">明日預測產量</p>
                                    <h2 className="text-4xl font-bold text-gray-800 mt-2">
                                        {displayResult.predictedYield} <span className="text-base font-normal text-gray-500">朵</span>
                                    </h2>
                                </div>
                                <div className="p-3 bg-blue-50 rounded-full text-blue-600">
                                    <TrendingUp size={24} />
                                </div>
                            </div>
                            <div className="mt-4 flex items-center text-sm text-gray-500">
                                <span>預測日期: {displayResult.date}</span>
                            </div>
                        </div>

                        {/* 狀態診斷卡片 */}
                        <div className={`bg-white rounded-lg shadow-md p-6 border-l-4 ${
                            displayResult.status !== "Normal" ? "border-red-500" : "border-green-500"
                        }`}>
                            <div className="flex justify-between items-start">
                                <div>
                                    <p className="text-gray-500 text-sm font-medium">系統診斷狀態</p>
                                    <h2 className={`text-2xl font-bold mt-2 ${
                                        displayResult.status !== "Normal" ? "text-red-600" : "text-green-600"
                                    }`}>
                                        {displayResult.status !== "Normal" ? "⚠️ 產量異常警報" : "✅ 產量正常"}
                                    </h2>
                                </div>
                                <div className={`p-3 rounded-full ${
                                    displayResult.status !== "Normal" ? "bg-red-50 text-red-600" : "bg-green-50 text-green-600"
                                }`}>
                                    {displayResult.status !== "Normal" ? <AlertTriangle size={24} /> : <CheckCircle size={24} />}
                                </div>
                            </div>
                            <div className="mt-4 text-sm text-gray-600">
                                模型解釋力 (Confidence): {(displayResult.confidence * 100).toFixed(1)}%
                            </div>
                        </div>

                        {/* 根因分析列表 */}
                        <div className="bg-white rounded-lg shadow-md p-6">
                            <h3 className="text-lg font-bold text-gray-800 flex items-center gap-2 mb-4">
                                <Search size={20} className="text-gray-500" />
                                根因診斷 (Top Factors)
                            </h3>
                            <div className="space-y-3">
                                {displayResult.rootCauses.map((cause, index) => (
                                    <div key={index} className="flex justify-between items-center p-3 bg-gray-50 rounded-lg">
                                        <div>
                                            <p className="font-medium text-gray-700 text-sm">
                                                {/* 簡單翻譯一下欄位名稱 */}
                                                {cause.factor === 'T_Avg' ? '平均溫度' : 
                                                 cause.factor === 'H_Avg' ? '平均濕度' : 
                                                 cause.factor === 'Rsum' ? '累積光照' : cause.factor}
                                            </p>
                                            <p className="text-xs text-gray-500">數值: {cause.value}</p>
                                        </div>
                                        <span className="text-xs px-2 py-1 rounded-full font-medium bg-blue-100 text-blue-700">
                                            {cause.impact}
                                        </span>
                                    </div>
                                ))}
                            </div>
                        </div>
                    </div>

                    {/* 右側：主圖表 */}
                    <div className="col-span-1 md:col-span-2 bg-white rounded-lg shadow-md p-6 flex flex-col">
                        <div className="flex justify-between items-center mb-6">
                            <h3 className="text-lg font-bold text-gray-800 flex items-center gap-2">
                                <Activity size={20} className="text-gray-500" />
                                環境趨勢監控 (最近 14 天)
                            </h3>
                            <div className="text-xs text-gray-400">
                                *顯示最近溫室溫度變化
                            </div>
                        </div>

                        <div className="flex-1 w-full min-h-[400px]">
                            <ResponsiveContainer width="100%" height="100%">
                                <LineChart data={chartData} margin={{ top: 20, right: 30, left: 20, bottom: 20 }}>
                                    <CartesianGrid strokeDasharray="3 3" vertical={false} stroke="#e5e7eb" />
                                    <XAxis 
                                        dataKey="date" 
                                        axisLine={false} 
                                        tickLine={false} 
                                        tick={{ fill: '#6b7280', fontSize: 12 }} 
                                        dy={10}
                                    />
                                    <YAxis 
                                        axisLine={false} 
                                        tickLine={false} 
                                        tick={{ fill: '#6b7280', fontSize: 12 }} 
                                        domain={['auto', 'auto']}
                                    />
                                    <Tooltip 
                                        contentStyle={{ backgroundColor: '#fff', borderRadius: '8px', border: 'none', boxShadow: '0 4px 6px -1px rgb(0 0 0 / 0.1)' }}
                                    />
                                    <Legend />
                                    <Line 
                                        type="monotone" 
                                        dataKey="value" 
                                        stroke="#f59e0b" 
                                        strokeWidth={3}
                                        dot={{ r: 4, fill: "#f59e0b" }}
                                        name="平均溫度 (°C)"
                                    />
                                </LineChart>
                            </ResponsiveContainer>
                        </div>
                        <div className="mt-4 p-4 bg-gray-50 rounded-lg text-sm text-gray-600 border border-gray-200">
                            <strong>💡 數據說明：</strong> 
                            左側顯示的是 AI 針對「明天」的產量預測；上方圖表顯示的是近期溫室的環境溫度趨勢，這通常是影響蘭花產量最關鍵的因素。
                        </div>
                    </div>

                </div>
            )}
        </div>
    );
}