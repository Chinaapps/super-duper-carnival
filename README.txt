# 音频资源目录

本项目采用程序化音频生成（Web Audio API），无需外部音频文件。
所有音效（技能释放、打击、采集等）均在 script.js 中通过代码实时合成。

如需替换为真实音频，可将 .mp3/.ogg 文件放入此目录，
并在 script.js 中修改 AudioLoader 路径即可。
