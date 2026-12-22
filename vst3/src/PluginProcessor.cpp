#include "PluginProcessor.h"
#include "PluginEditor.h"

LerchAudioProcessor::LerchAudioProcessor()
    : AudioProcessor(BusesProperties().withOutput("Output", juce::AudioChannelSet::stereo(), true)),
      Thread("LerchWorker"),
      apvts(*this, nullptr, "PARAMS", createParameterLayout()) {
    engine.computeSlot(2, 0, 0.72, 1.8, 4.2, 1.0, 0.0);
    currL = prevL = engine.tableL[2];
    currR = prevR = engine.tableR[2];
    startThread(juce::Thread::Priority::normal);
}

LerchAudioProcessor::~LerchAudioProcessor() { stopThread(500); }

juce::AudioProcessorValueTreeState::ParameterLayout LerchAudioProcessor::createParameterLayout() {
    std::vector<std::unique_ptr<juce::RangedAudioParameter>> p;
    p.push_back(std::make_unique<juce::AudioParameterFloat>("r",      "Radius |z|", 0.05f, 0.99f, 0.72f));
    p.push_back(std::make_unique<juce::AudioParameterFloat>("s_re",   "Re(s)",     -4.0f,  8.0f,  1.80f));
    p.push_back(std::make_unique<juce::AudioParameterFloat>("s_im",   "Im(s)",    -24.0f, 24.0f,  4.20f));
    p.push_back(std::make_unique<juce::AudioParameterFloat>("a_re",   "Re(a)",      0.10f, 8.0f,  1.00f));
    p.push_back(std::make_unique<juce::AudioParameterFloat>("a_im",   "Im(a)",     -4.0f,  4.0f,  0.00f));
    p.push_back(std::make_unique<juce::AudioParameterFloat>("cutoff", "Cutoff Hz",  120.0f, 16000.0f, 3600.0f));
    p.push_back(std::make_unique<juce::AudioParameterFloat>("reso",   "Resonance",  0.0f,  0.95f, 0.25f));
    p.push_back(std::make_unique<juce::AudioParameterFloat>("gain",   "Master Gain",0.0f,  1.0f,  0.75f));
    return { p.begin(), p.end() };
}

void LerchAudioProcessor::run() {
    while (!threadShouldExit()) {
        double r   = apvts.getRawParameterValue("r")->load();
        double sRe = apvts.getRawParameterValue("s_re")->load();
        double sIm = apvts.getRawParameterValue("s_im")->load();
        double aRe = apvts.getRawParameterValue("a_re")->load();
        double aIm = apvts.getRawParameterValue("a_im")->load();
        if (r != lastR || sRe != lastSRe || sIm != lastSIm || aRe != lastARe || aIm != lastAIm) {
            lastR = r; lastSRe = sRe; lastSIm = sIm; lastARe = aRe; lastAIm = aIm;
            engine.computeSlot(2, 0, r, sRe, sIm, aRe, aIm);
            dirty.store(true);
        }
        wait(12);
    }
}

void LerchAudioProcessor::prepareToPlay(double sampleRate, int) {
    sr = sampleRate > 0 ? sampleRate : 48000.0;
    lpL1 = lpL2 = lpL3 = lpL4 = lpR1 = lpR2 = lpR3 = lpR4 = 0.0f;
}

void LerchAudioProcessor::processBlock(juce::AudioBuffer<float>& buffer, juce::MidiBuffer& midi) {
    juce::ScopedNoDenormals noDenormals;
    if (dirty.exchange(false)) {
        prevL = currL; prevR = currR;
        currL = engine.tableL[2]; currR = engine.tableR[2];
        xfade = 0.0f;
    }
    for (const auto meta : midi) {
        auto m = meta.getMessage();
        if (m.isNoteOn()) {
            int idx = 0;
            for (int i = 0; i < 64; ++i) if (!voices[i].gate && voices[i].env <= 0.001f) { idx = i; break; }
            voices[idx] = { m.getNoteNumber(), 440.0 * std::pow(2.0, (m.getNoteNumber() - 69) / 12.0), 0.0, 0.0f, true };
        } else if (m.isNoteOff()) {
            for (auto& v : voices) if (v.midi == m.getNoteNumber()) v.gate = false;
        } else if (m.isAllNotesOff()) {
            for (auto& v : voices) v.gate = false;
        }
    }
    auto* outL = buffer.getWritePointer(0);
    auto* outR = buffer.getNumChannels() > 1 ? buffer.getWritePointer(1) : outL;
    const float cutT = apvts.getRawParameterValue("cutoff")->load();
    const float resT = apvts.getRawParameterValue("reso")->load();
    const float gnT  = apvts.getRawParameterValue("gain")->load();
    const float att = 1.0f / (0.015f * (float)sr), rel = 1.0f / (0.28f * (float)sr), xfStep = 1.0f / (0.04f * (float)sr);

    for (int n = 0; n < buffer.getNumSamples(); ++n) {
        smCutoff += 0.002f * (cutT - smCutoff); smReso += 0.002f * (resT - smReso); smGain += 0.002f * (gnT - smGain);
        if (xfade < 1.0f) xfade = std::min(1.0f, xfade + xfStep);
        float sumL = 0.0f, sumR = 0.0f, wSum = 0.0f;
        for (auto& v : voices) {
            v.env = v.gate ? std::min(1.0f, v.env + att) : std::max(0.0f, v.env - rel);
            if (v.env <= 0.0001f) continue;
            wSum += v.env;
            double ph = v.phase * 1024.0; int i0 = (int)ph & 1023, i1 = (i0 + 1) & 1023; float f = (float)(ph - (int)ph);
            float sL = (1.0f - xfade) * (prevL[i0] + f * (prevL[i1] - prevL[i0])) + xfade * (currL[i0] + f * (currL[i1] - currL[i0]));
            float sR = (1.0f - xfade) * (prevR[i0] + f * (prevR[i1] - prevR[i0])) + xfade * (currR[i0] + f * (currR[i1] - currR[i0]));
            sumL += sL * v.env; sumR += sR * v.env;
            v.phase = std::fmod(v.phase + v.freq / sr, 1.0);
        }
        float norm = (smGain / std::sqrt(std::max(1.0f, wSum)));
        float fc = std::min(0.45f, 2.0f * std::sin((float)LerchTableEngine::PI * smCutoff / (float)sr));
        float fb = smReso * 3.8f * (1.0f - 0.15f * fc * fc);
        float inL = std::tanh(sumL * norm - fb * lpL4), inR = std::tanh(sumR * norm - fb * lpR4);
        lpL1 += fc * (inL - lpL1); lpL2 += fc * (lpL1 - lpL2); lpL3 += fc * (lpL2 - lpL3); lpL4 += fc * (lpL3 - lpL4);
        lpR1 += fc * (inR - lpR1); lpR2 += fc * (lpR1 - lpR2); lpR3 += fc * (lpR2 - lpR3); lpR4 += fc * (lpR3 - lpR4);
        outL[n] = std::tanh(lpL4 * (1.0f + 0.4f * smReso));
        outR[n] = std::tanh(lpR4 * (1.0f + 0.4f * smReso));
    }
}

void LerchAudioProcessor::getStateInformation(juce::MemoryBlock& dest) {
    if (auto xml = apvts.copyState().createXml()) copyXmlToBinary(*xml, dest);
}
void LerchAudioProcessor::setStateInformation(const void* data, int size) {
    if (auto xml = getXmlFromBinary(data, size)) apvts.replaceState(juce::ValueTree::fromXml(*xml));
}
juce::AudioProcessorEditor* LerchAudioProcessor::createEditor() { return new LerchAudioEditor(*this); }
juce::AudioProcessor* JUCE_CALLTYPE createPluginFilter() { return new LerchAudioProcessor(); }
