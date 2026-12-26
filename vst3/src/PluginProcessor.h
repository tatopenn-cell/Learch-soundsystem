#pragma once
#include <juce_audio_processors/juce_audio_processors.h>
#include <array>
#include <atomic>
#include "LerchTableEngine.h"

struct Voice {
    int midi = -1;
    double freq = 440.0;
    double phase = 0.0;
    float env = 0.0f;
    bool gate = false;
    bool peaked = false;
};

class LerchAudioProcessor : public juce::AudioProcessor, private juce::Thread {
public:
    LerchAudioProcessor();
    ~LerchAudioProcessor() override;

    void prepareToPlay(double sampleRate, int samplesPerBlock) override;
    void releaseResources() override {}
    void processBlock(juce::AudioBuffer<float>&, juce::MidiBuffer&) override;

    juce::AudioProcessorEditor* createEditor() override;
    bool hasEditor() const override { return true; }

    const juce::String getName() const override { return "Lerch-SOUNDSYSTEM"; }
    bool acceptsMidi() const override { return true; }
    bool producesMidi() const override { return false; }
    double getTailLengthSeconds() const override { return 10.0; }

    int getNumPrograms() override { return 1; }
    int getCurrentProgram() override { return 0; }
    void setCurrentProgram(int) override {}
    const juce::String getProgramName(int) override { return "Init"; }
    void changeProgramName(int, const juce::String&) override {}

    void getStateInformation(juce::MemoryBlock& destData) override;
    void setStateInformation(const void* data, int sizeInBytes) override;

    juce::AudioProcessorValueTreeState apvts;

private:
    void run() override;
    static juce::AudioProcessorValueTreeState::ParameterLayout createParameterLayout();

    LerchTableEngine engine;
    std::array<float, 1024> prevL{}, prevR{}, currL{}, currR{};
    float xfade = 1.0f;
    std::atomic<bool> dirty{true};
    std::array<double, 14> last{};
    lerch_fx::Weights fxWeights{};
    lerch_fx::Echo echo;
    // the envelope of the filter, restarted by every note (one filter for all the voices, as in a mono bass synth)
    float eg = 0.0f, egAccent = 0.0f;

    std::array<Voice, 64> voices{};
    double sr = 48000.0;
    float lpL1 = 0, lpL2 = 0, lpL3 = 0, lpL4 = 0;
    float lpR1 = 0, lpR2 = 0, lpR3 = 0, lpR4 = 0;
    float smCutoff = 3200.0f, smReso = 0.25f, smGain = 0.7f;
};
