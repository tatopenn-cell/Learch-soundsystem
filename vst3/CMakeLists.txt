cmake_minimum_required(VERSION 3.22)
project(LerchSOUNDSYSTEM VERSION 1.0.0)

set(CMAKE_CXX_STANDARD 17)
set(CMAKE_CXX_STANDARD_REQUIRED ON)

include(FetchContent)
FetchContent_Declare(
    JUCE
    URL https://github.com/juce-framework/JUCE/archive/refs/tags/8.0.6.zip
)
FetchContent_MakeAvailable(JUCE)

juce_add_plugin(LerchSOUNDSYSTEM
    COMPANY_NAME "TatoPenn"
    IS_SYNTH TRUE
    NEEDS_MIDI_INPUT TRUE
    NEEDS_MIDI_OUTPUT FALSE
    IS_MIDI_EFFECT FALSE
    EDITOR_WANTS_KEYBOARD_FOCUS TRUE
    COPY_PLUGIN_AFTER_BUILD FALSE
    PLUGIN_MANUFACTURER_CODE Tato
    PLUGIN_CODE Lrch
    FORMATS VST3 Standalone
    PRODUCT_NAME "Lerch-SOUNDSYSTEM"
)

target_sources(LerchSOUNDSYSTEM PRIVATE
    src/PluginProcessor.cpp
    src/PluginEditor.cpp
    ../src/hyp2f1_ariadne.c
)

target_include_directories(LerchSOUNDSYSTEM PRIVATE src ${CMAKE_CURRENT_SOURCE_DIR}/../src)

target_compile_definitions(LerchSOUNDSYSTEM PUBLIC
    JUCE_WEB_BROWSER=0
    JUCE_USE_CURL=0
    JUCE_VST3_CAN_REPLACE_VST2=0
)

target_link_libraries(LerchSOUNDSYSTEM PRIVATE
    juce::juce_audio_utils
    juce::juce_dsp
PUBLIC
    juce::juce_recommended_config_flags
    juce::juce_recommended_lto_flags
    juce::juce_recommended_warning_flags
)
