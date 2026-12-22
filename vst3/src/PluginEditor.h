#pragma once
#include <juce_gui_basics/juce_gui_basics.h>
#include "PluginProcessor.h"

class LerchAudioEditor : public juce::AudioProcessorEditor {
public:
    explicit LerchAudioEditor(LerchAudioProcessor&);
    void paint(juce::Graphics&) override;
    void resized() override;

private:
    LerchAudioProcessor& proc;
    struct Knob {
        juce::Slider slider;
        juce::Label label;
        std::unique_ptr<juce::AudioProcessorValueTreeState::SliderAttachment> att;
    };
    std::array<Knob, 8> knobs;
};
